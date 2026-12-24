import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
import type { CloudCall, SdpPayload } from '../types';
import { auth } from '../lib/firebase';
import {
  answerCallSession,
  attachCallOffer,
  sendIceCandidate,
  subscribeCallDoc,
  subscribeIceCandidates,
  updateCallStatus,
} from '../services/firestore';
import { Avatar } from './Avatar';

const FALLBACK_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:openrelay.metered.ca:80' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turns:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
  iceCandidatePoolSize: 6,
};

async function fetchRtcConfig(): Promise<RTCConfiguration> {
  try {
    const user = auth.currentUser;
    if (!user) return FALLBACK_RTC_CONFIG;
    const token = await user.getIdToken();
    const res = await fetch('/api/turn', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return FALLBACK_RTC_CONFIG;
    const data = (await res.json()) as { iceServers?: RTCIceServer[] };
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return {
        iceServers: data.iceServers,
        iceCandidatePoolSize: 6,
      };
    }
  } catch {
    // Use fallback STUN + Open Relay TURN config
  }
  return FALLBACK_RTC_CONFIG;
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

interface CallOverlayProps {
  call: CloudCall;
  myUid: string;
  onAnswer?: () => void;
  onClose: () => void;
}

export function CallOverlay({ call, myUid, onAnswer, onClose }: CallOverlayProps) {
  const isCaller = call.callerId === myUid;
  const peerName = isCaller ? call.calleeName : call.callerName;
  const peerAvatar = isCaller ? call.calleeAvatar : call.callerAvatar;

  const [status, setStatus] = useState<'ringing' | 'connecting' | 'connected' | 'ended'>(
    call.status === 'answered' ? 'connecting' : 'ringing'
  );
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(!call.video);
  const [errMsg, setErrMsg] = useState('');
  const [answeredByMe, setAnsweredByMe] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [videoFit, setVideoFit] = useState<'cover' | 'contain'>('cover');

  const containerRef = useRef<HTMLDivElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pcInitPromiseRef = useRef<Promise<RTCPeerConnection> | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const remoteDescSetRef = useRef(false);
  const queuedCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const startedRef = useRef(false);
  const closedRef = useRef(false);
  const answeredByMeRef = useRef(false);
  const latestOfferRef = useRef<SdpPayload | undefined>(call.offer);
  const everConnectedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onAnswerRef = useRef(onAnswer);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    onAnswerRef.current = onAnswer;
  }, [onAnswer]);

  const attachRemoteMedia = useCallback(() => {
    const stream = remoteStreamRef.current;
    if (!stream) return;
    if (call.video) {
      const videoEl = remoteVideoRef.current;
      if (videoEl) {
        if (videoEl.srcObject !== stream) videoEl.srcObject = stream;
        void videoEl.play().catch(() => {});
      }
    } else {
      const audioEl = remoteAudioRef.current;
      if (audioEl) {
        if (audioEl.srcObject !== stream) audioEl.srcObject = stream;
        void audioEl.play().catch(() => {});
      }
    }
  }, [call.video]);

  const cleanupMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
  }, []);

  const exitBrowserFullscreen = useCallback(() => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  const finishCall = async (targetStatus: 'ended' | 'declined' = 'ended') => {
    if (closedRef.current) return;
    closedRef.current = true;
    exitBrowserFullscreen();
    cleanupMedia();
    setStatus('ended');
    await updateCallStatus(call.id, targetStatus);
    onCloseRef.current();
  };

  const isIncomingRinging = !isCaller && !answeredByMe && call.status === 'ringing';
  const isOutgoingRinging = isCaller && status === 'ringing';

  // Play synthesized ringtone + vibrate for incoming calls, soft ringback for outgoing calls
  useEffect(() => {
    if (!isIncomingRinging && !isOutgoingRinging) return;

    let audioCtx: AudioContext | null = null;
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        audioCtx = new Ctor();
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }
      }
    } catch {
      audioCtx = null;
    }

    const playBurst = () => {
      if (isIncomingRinging && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([400, 200, 400]);
        } catch {
          // Ignore vibration permission errors
        }
      }
      if (!audioCtx || audioCtx.state === 'closed') return;
      try {
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }
        const now = audioCtx.currentTime;
        const duration = isIncomingRinging ? 0.9 : 0.7;
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(isIncomingRinging ? 0.08 : 0.03, now + 0.04);
        gain.gain.setValueAtTime(isIncomingRinging ? 0.08 : 0.03, now + duration - 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        gain.connect(audioCtx.destination);

        const freqs = isIncomingRinging ? [440, 480] : [425];
        freqs.forEach((f) => {
          if (!audioCtx) return;
          const osc = audioCtx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = f;
          osc.connect(gain);
          osc.start(now);
          osc.stop(now + duration);
        });
      } catch {
        // Ignore audio autoplay blocks until user interacts
      }
    };

    playBurst();
    const interval = window.setInterval(playBurst, isIncomingRinging ? 2600 : 3200);

    return () => {
      window.clearInterval(interval);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(0);
        } catch {
          // Ignore
        }
      }
      if (audioCtx && audioCtx.state !== 'closed') {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [isIncomingRinging, isOutgoingRinging]);

  // Start counting duration only once the call is truly connected
  useEffect(() => {
    if (status !== 'connected') return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  // Keep native fullscreen state in sync with browser UI / Back button
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const flushCandidates = useCallback(async (pc: RTCPeerConnection) => {
    while (queuedCandidatesRef.current.length > 0) {
      const c = queuedCandidatesRef.current.shift();
      if (c) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          // ignore duplicate/stale ICE
        }
      }
    }
  }, []);

  const markConnectionState = useCallback(
    (_pc: RTCPeerConnection, state: string) => {
      if (closedRef.current) return;
      if (state === 'connected' || state === 'completed') {
        everConnectedRef.current = true;
        setStatus('connected');
        setErrMsg('');
        attachRemoteMedia();
      } else if (state === 'disconnected') {
        if (everConnectedRef.current) {
          setErrMsg('Reconnecting...');
        }
      } else if (state === 'failed') {
        if (!everConnectedRef.current) {
          setStatus('connecting');
        }
        setErrMsg('Could not connect over mobile data. Check signal or try again.');
      }
    },
    [attachRemoteMedia]
  );

  const ensurePeerConnection = useCallback(async (): Promise<RTCPeerConnection> => {
    if (pcRef.current) return pcRef.current;
    if (pcInitPromiseRef.current) return pcInitPromiseRef.current;

    const init = (async () => {
      const rtcConfig = await fetchRtcConfig();
      if (closedRef.current) {
        throw new Error('CALL_CLOSED');
      }
      const pc = new RTCPeerConnection(rtcConfig);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      attachRemoteMedia();

      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams[0]?.getTracks() ?? (event.track ? [event.track] : []);
        incomingTracks.forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
          if (track.kind === 'video') {
            setHasRemoteVideo(true);
            track.onunmute = () => setHasRemoteVideo(true);
            track.onended = () => setHasRemoteVideo(false);
          }
        });
        attachRemoteMedia();
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendIceCandidate(call.id, myUid, event.candidate.toJSON());
        }
      };

      pc.onconnectionstatechange = () => {
        markConnectionState(pc, pc.connectionState);
      };

      pc.oniceconnectionstatechange = () => {
        markConnectionState(pc, pc.iceConnectionState);
      };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.video ? { facingMode: 'user' } : false,
        });
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          void localVideoRef.current.play().catch(() => {});
        }
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      } catch {
        setErrMsg('Allow microphone/camera access in your browser to complete the call.');
      }

      return pc;
    })();

    pcInitPromiseRef.current = init;
    try {
      return await init;
    } finally {
      pcInitPromiseRef.current = null;
    }
  }, [attachRemoteMedia, call.id, call.video, markConnectionState, myUid]);

  const completeAnswerWithOffer = useCallback(
    async (pc: RTCPeerConnection, offer: SdpPayload) => {
      if (remoteDescSetRef.current || closedRef.current) return;
      remoteDescSetRef.current = true;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushCandidates(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (answer.sdp) {
        await answerCallSession(call.id, { type: 'answer', sdp: answer.sdp });
      }
      setErrMsg('');
    },
    [call.id, flushCandidates]
  );

  // Start outgoing call offer immediately if caller
  useEffect(() => {
    if (!isCaller || startedRef.current) return;
    startedRef.current = true;

    (async () => {
      try {
        const pc = await ensurePeerConnection();
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (offer.sdp) {
          await attachCallOffer(call.id, { type: 'offer', sdp: offer.sdp });
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'CALL_CLOSED') return;
        setErrMsg('Could not start call.');
      }
    })();
  }, [call.id, ensurePeerConnection, isCaller]);

  // Subscribe to call status & SDP signaling
  useEffect(() => {
    const unsubCall = subscribeCallDoc(call.id, (latest) => {
      if (!latest || closedRef.current) return;
      if (latest.offer) {
        latestOfferRef.current = latest.offer;
      }
      if (latest.status === 'declined' || latest.status === 'ended') {
        closedRef.current = true;
        exitBrowserFullscreen();
        cleanupMedia();
        setStatus('ended');
        onCloseRef.current();
        return;
      }
      if (
        isCaller &&
        latest.answer &&
        !remoteDescSetRef.current &&
        pcRef.current &&
        pcRef.current.signalingState === 'have-local-offer'
      ) {
        remoteDescSetRef.current = true;
        setStatus((prev) => (prev === 'connected' ? prev : 'connecting'));
        pcRef.current
          .setRemoteDescription(new RTCSessionDescription(latest.answer))
          .then(() => {
            if (pcRef.current) void flushCandidates(pcRef.current);
          })
          .catch(() => {
            remoteDescSetRef.current = false;
          });
      }
      // If callee tapped Answer slightly before the offer arrived, finish answering now
      if (!isCaller && answeredByMeRef.current && latest.offer && !remoteDescSetRef.current && pcRef.current) {
        void completeAnswerWithOffer(pcRef.current, latest.offer).catch(() => {
          remoteDescSetRef.current = false;
          setErrMsg('Could not answer call.');
        });
      }
    });

    const unsubCand = subscribeIceCandidates(call.id, ({ senderId, init }) => {
      if (senderId === myUid || closedRef.current) return;
      if (pcRef.current && remoteDescSetRef.current) {
        pcRef.current.addIceCandidate(new RTCIceCandidate(init)).catch(() => {});
      } else {
        queuedCandidatesRef.current.push(init);
      }
    });

    return () => {
      unsubCall();
      unsubCand();
    };
  }, [
    call.id,
    cleanupMedia,
    completeAnswerWithOffer,
    exitBrowserFullscreen,
    flushCandidates,
    isCaller,
    myUid,
  ]);

  useEffect(() => {
    return () => {
      exitBrowserFullscreen();
      cleanupMedia();
    };
  }, [cleanupMedia, exitBrowserFullscreen]);

  const handleAnswer = async () => {
    answeredByMeRef.current = true;
    // Lock App's activeCallId to this call BEFORE Firestore changes status from 'ringing' -> 'answered'
    onAnswerRef.current?.();
    setAnsweredByMe(true);
    setStatus('connecting');
    try {
      const pc = await ensurePeerConnection();
      const offer = latestOfferRef.current || call.offer;
      if (!offer) {
        setErrMsg('Waiting for caller signal...');
        return;
      }
      await completeAnswerWithOffer(pc, offer);
    } catch (err) {
      if (err instanceof Error && err.message === 'CALL_CLOSED') return;
      remoteDescSetRef.current = false;
      setErrMsg('Could not answer call.');
    }
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCam = () => {
    if (!call.video) return;
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      setControlsHidden(false);
    } else if (typeof el.requestFullscreen === 'function') {
      void el
        .requestFullscreen()
        .then(() => {
          setIsFullscreen(true);
          setControlsHidden(true);
        })
        .catch(() => {
          setControlsHidden((prev) => !prev);
        });
    } else {
      // iOS Safari fallback: toggle immersive full-bleed mode with hidden controls
      setControlsHidden((prev) => !prev);
    }
  };

  const handleSurfaceTap = () => {
    attachRemoteMedia();
    if (call.video && status === 'connected') {
      setControlsHidden((prev) => !prev);
    }
  };

  const showImmersiveVideo = call.video && status === 'connected' && hasRemoteVideo;
  const hideChrome = showImmersiveVideo && controlsHidden;

  const statusLabel = isIncomingRinging
    ? `Incoming ${call.video ? 'video' : 'audio'} call...`
    : status === 'ringing'
      ? 'Calling...'
      : status === 'connecting'
        ? 'Connecting...'
        : status === 'connected'
          ? formatDuration(elapsedSec)
          : 'Call ended';

  return (
    <div
      ref={containerRef}
      onClick={handleSurfaceTap}
      className="fixed inset-0 z-[70] h-dvh bg-black flex flex-col justify-between text-white overflow-hidden select-none"
    >
      {!call.video && <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />}

      {call.video && (
        <>
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            onClick={(e) => {
              e.stopPropagation();
              handleSurfaceTap();
            }}
            className={`absolute inset-0 w-full h-full bg-black ${
              videoFit === 'contain' ? 'object-contain' : 'object-cover'
            }`}
          />

          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            onClick={(e) => {
              e.stopPropagation();
              setVideoFit((prev) => (prev === 'cover' ? 'contain' : 'cover'));
            }}
            className={`absolute top-[max(1rem,env(safe-area-inset-top))] right-4 rounded-2xl object-cover -scale-x-100 bg-[#202124] border border-white/25 z-20 transition-all duration-200 shadow-lg ${
              hideChrome ? 'w-20 h-28 opacity-75' : 'w-24 h-36 sm:w-28 sm:h-40'
            }`}
          />

          {!hideChrome && (
            <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/75 pointer-events-none z-10" />
          )}
        </>
      )}

      {/* Header / Status & Timer */}
      <div
        className={`relative z-20 transition-opacity duration-200 ${
          hideChrome && !errMsg ? 'opacity-0 pointer-events-none' : 'opacity-100'
        } ${
          showImmersiveVideo
            ? 'flex flex-col items-start text-left pl-4 pr-32 pt-[max(1rem,env(safe-area-inset-top))] space-y-1'
            : 'flex flex-col items-center text-center px-6 pt-[max(3.5rem,env(safe-area-inset-top))] space-y-3'
        }`}
      >
        {!showImmersiveVideo && <Avatar name={peerName} src={peerAvatar} size="xl" />}
        <h2
          className={
            showImmersiveVideo
              ? 'text-lg font-bold drop-shadow'
              : 'text-2xl font-bold'
          }
        >
          {peerName}
        </h2>
        <p
          className={`text-sm tabular-nums ${
            status === 'connected'
              ? 'text-white font-semibold'
              : 'text-white/80'
          } ${showImmersiveVideo ? 'drop-shadow' : ''}`}
        >
          {statusLabel}
        </p>
        {errMsg && (
          <p className="text-xs text-[#ffe9a0] bg-[#4a3f10]/90 rounded-lg px-3 py-1.5 max-w-xs">
            {errMsg}
          </p>
        )}
      </div>

      {/* Tap hint when connected video is showing */}
      {showImmersiveVideo && !hideChrome && !errMsg && (
        <div className="relative z-20 flex justify-center pointer-events-none">
          <span className="text-[11px] text-white/70 bg-black/35 rounded-full px-3 py-1">
            Tap video for full screen
          </span>
        </div>
      )}

      {/* Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-20 flex items-center justify-center gap-4 px-6 pb-[max(2rem,env(safe-area-inset-bottom))] transition-opacity duration-200 ${
          hideChrome ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {isIncomingRinging ? (
          <>
            <button
              type="button"
              onClick={() => void finishCall('declined')}
              aria-label="Decline call"
              className="w-16 h-16 rounded-full bg-[#c62828] hover:bg-[#d93636] flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <button
              type="button"
              onClick={() => void handleAnswer()}
              aria-label="Answer call"
              className="w-16 h-16 rounded-full bg-[#1c7c0f] hover:bg-[#229613] flex items-center justify-center cursor-pointer transition-colors"
            >
              {call.video ? <Video className="w-7 h-7" /> : <Phone className="w-7 h-7" />}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`w-13 h-13 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                micMuted ? 'bg-white text-black' : 'bg-white/20 text-white hover:bg-white/30'
              }`}
            >
              {micMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>

            {call.video && (
              <button
                type="button"
                onClick={toggleCam}
                aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                className={`w-13 h-13 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  camOff ? 'bg-white text-black' : 'bg-white/20 text-white hover:bg-white/30'
                }`}
              >
                {camOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
              </button>
            )}

            {call.video && (
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen || controlsHidden ? 'Exit full screen' : 'Full screen'}
                className="w-13 h-13 rounded-full bg-white/20 text-white hover:bg-white/30 flex items-center justify-center cursor-pointer transition-colors"
              >
                {isFullscreen || controlsHidden ? (
                  <Minimize2 className="w-5 h-5" />
                ) : (
                  <Maximize2 className="w-5 h-5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void finishCall('ended')}
              aria-label="End call"
              className="w-16 h-16 rounded-full bg-[#c62828] hover:bg-[#d93636] flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
