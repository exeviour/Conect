import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import type { CloudCall } from '../types';
import {
  answerCallSession,
  attachCallOffer,
  sendIceCandidate,
  subscribeCallDoc,
  subscribeIceCandidates,
  updateCallStatus,
} from '../services/firestore';
import { Avatar } from './Avatar';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface CallOverlayProps {
  call: CloudCall;
  myUid: string;
  onClose: () => void;
}

export function CallOverlay({ call, myUid, onClose }: CallOverlayProps) {
  const isCaller = call.callerId === myUid;
  const peerName = isCaller ? call.calleeName : call.callerName;
  const peerAvatar = isCaller ? call.calleeAvatar : call.callerAvatar;

  const [status, setStatus] = useState<'ringing' | 'connecting' | 'connected' | 'ended'>(
    call.status === 'answered' ? 'connecting' : 'ringing'
  );
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(!call.video);
  const [errMsg, setErrMsg] = useState('');
  const [answeredByMe, setAnsweredByMe] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const remoteDescSetRef = useRef(false);
  const queuedCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const startedRef = useRef(false);
  const closedRef = useRef(false);

  const cleanupMedia = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
  };

  const finishCall = async (targetStatus: 'ended' | 'declined' = 'ended') => {
    if (closedRef.current) return;
    closedRef.current = true;
    cleanupMedia();
    setStatus('ended');
    await updateCallStatus(call.id, targetStatus);
    onClose();
  };

  const ensurePeerConnection = async (): Promise<RTCPeerConnection> => {
    if (pcRef.current) return pcRef.current;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;

    pc.ontrack = (event) => {
      event.streams[0]?.getTracks().forEach((track) => {
        remoteStream.addTrack(track);
      });
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
      setStatus('connected');
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void sendIceCandidate(call.id, myUid, event.candidate.toJSON());
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setStatus('connected');
      } else if (pc.connectionState === 'failed') {
        setErrMsg('Connection failed. Mobile networks may need a TURN relay server.');
      }
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.video ? { facingMode: 'user' } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    } catch {
      setErrMsg('Allow microphone/camera access in your browser to complete the call.');
    }

    return pc;
  };

  const flushCandidates = async (pc: RTCPeerConnection) => {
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
  };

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
      } catch {
        setErrMsg('Could not start call.');
      }
    })();

    return () => {
      cleanupMedia();
    };
  }, [call.id, isCaller]);

  // Subscribe to call status & SDP signaling
  useEffect(() => {
    const unsubCall = subscribeCallDoc(call.id, (latest) => {
      if (!latest || closedRef.current) return;
      if (latest.status === 'declined' || latest.status === 'ended') {
        closedRef.current = true;
        cleanupMedia();
        setStatus('ended');
        onClose();
        return;
      }
      if (isCaller && latest.answer && !remoteDescSetRef.current && pcRef.current) {
        remoteDescSetRef.current = true;
        setStatus('connecting');
        pcRef.current
          .setRemoteDescription(new RTCSessionDescription(latest.answer))
          .then(() => {
            if (pcRef.current) void flushCandidates(pcRef.current);
          })
          .catch(() => {});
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
  }, [call.id, isCaller, myUid, onClose]);

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, []);

  const handleAnswer = async () => {
    setAnsweredByMe(true);
    setStatus('connecting');
    try {
      const pc = await ensurePeerConnection();
      if (!call.offer) {
        setErrMsg('Waiting for caller signal...');
        return;
      }
      await pc.setRemoteDescription(new RTCSessionDescription(call.offer));
      remoteDescSetRef.current = true;
      await flushCandidates(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (answer.sdp) {
        await answerCallSession(call.id, { type: 'answer', sdp: answer.sdp });
      }
    } catch {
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

  const isIncomingRinging = !isCaller && !answeredByMe && call.status === 'ringing';

  return (
    <div className="fixed inset-0 z-[70] bg-black flex flex-col justify-between p-6 text-white">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {call.video && (
        <>
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="absolute inset-0 w-full h-full object-cover bg-black"
          />
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute top-16 right-4 w-28 h-40 rounded-2xl object-cover bg-[#202124] border border-white/25 z-10"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/80 pointer-events-none" />
        </>
      )}

      <div className="relative z-10 flex flex-col items-center text-center pt-10 space-y-3">
        {(!call.video || status !== 'connected') && (
          <Avatar name={peerName} src={peerAvatar} size="xl" />
        )}
        <h2 className="text-2xl font-bold">{peerName}</h2>
        <p className="text-sm text-white/80">
          {isIncomingRinging
            ? `Incoming ${call.video ? 'video' : 'audio'} call...`
            : status === 'ringing'
              ? 'Calling...'
              : status === 'connecting'
                ? 'Connecting...'
                : status === 'connected'
                  ? 'Connected'
                  : 'Call ended'}
        </p>
        {errMsg && (
          <p className="text-xs text-[#ffe9a0] bg-[#4a3f10]/90 rounded-lg px-3 py-1.5 max-w-xs">
            {errMsg}
          </p>
        )}
      </div>

      <div className="relative z-10 flex items-center justify-center gap-5 pb-6">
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
