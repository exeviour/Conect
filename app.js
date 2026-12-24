'use strict';
const $ = id => document.getElementById(id);
// All text goes in with textContent, so nothing a user types can run as code.
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
const btn = (label, fn, cls = 'btn') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };
function field(label, type = 'text') {
  const i = el(type === 'area' ? 'textarea' : 'input');
  if (type !== 'area') i.type = type;
  i.placeholder = label; i.setAttribute('aria-label', label);
  return i;
}
const add = (...n) => $('view').append(...n.filter(Boolean));
const when = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const CATEGORIES = ['Vehicles','Properties for rent','Properties for sale','Womenswear','Menswear','Furniture','Electronics','Antiques and collectibles','Arts and crafts','Baby','Books, films and music','Car parts','Childrenswear and baby','DIY','Free','Garage sale','Health and beauty','Home and kitchen','Jewellery and watches','Luggage and bags','Miscellaneous','Musical instruments','Patio and garden','Pet supplies','Sporting goods','Toys and games'];

let sb, me = null, renderId = 0, chatWith = null, live = null, muted = true;

// Stops the app with a clear message when the database says no.
async function ok(query) { const { data, error } = await query; if (error) throw error; return data; }
function fail(e) { console.error(e); alert(e.message || 'Something went wrong. Check your connection.'); }
const safe = fn => async (...a) => { try { await fn(...a); } catch (e) { fail(e); } };

const url = path => path ? sb.storage.from('media').getPublicUrl(path).data.publicUrl : '';
function face(p, big) {
  const f = el('i', 'face' + (big ? ' big' : ''), p.avatar ? '' : p.name[0].toUpperCase());
  if (p.avatar) f.style.backgroundImage = `url("${url(p.avatar)}")`;
  return f;
}
const who = (p, sub) => el('div', 'row', btn(face(p), () => go('profile', p.id), ''),
  el('div', 'grow', btn(el('b', '', p.name), () => go('profile', p.id), ''), sub ? el('div', 'muted', sub) : null));
function media(m, controls) {
  const video = m.type.startsWith('video');
  const e = el(video ? 'video' : 'img');
  e.src = url(m.path) + (video ? '#t=0.1' : '');   // #t shows a picture instead of a blank box
  if (video) { e.controls = !!controls; e.playsInline = true; e.preload = 'metadata'; } else { e.alt = 'Shared photo'; e.loading = 'lazy'; }
  return e;
}

/* ---------- files ---------- */
function shrink(file, max = 1600) {
  if (!file.type.startsWith('image') || file.type === 'image/gif') return Promise.resolve(file);
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = el('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      c.toBlob(b => res(b || file), 'image/jpeg', 0.8);
    };
    img.onerror = () => res(file);
    img.src = URL.createObjectURL(file);
  });
}
async function upload(file, max) {
  const body = await shrink(file, max);
  if (body.size > 50 * 1048576) throw new Error('Each file must be under 50 MB.');
  const path = `${me.id}/${crypto.randomUUID()}`;
  await ok(sb.storage.from('media').upload(path, body, { contentType: body.type }));
  return { path, type: body.type };
}
function picker(label, multiple, accept, onFiles, cls = 'btn grey') {
  const i = el('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.hidden = true;
  const text = el('span', '', label), l = el('label', cls, text, i);
  i.onchange = safe(async () => {
    const files = [...i.files]; if (!files.length) return;
    if (files.length > 10) throw new Error('Choose up to 10 files.');
    text.textContent = 'Uploading…';
    try { await onFiles(files); } finally { text.textContent = label; i.value = ''; }
  });
  return l;
}
async function createPost(kind, body, files) {
  const items = [];
  for (const f of files) items.push(await upload(f));
  await ok(sb.from('posts').insert({ kind, body, media: items, has_video: kind === 'post' && items.some(m => m.type.startsWith('video')) }));
  go(current.page, current.arg);
}

/* ---------- posts ---------- */
const POST = '*, author:profiles!posts_user_id_fkey(id,name,avatar), likes(user_id), comments(count), favorites(user_id)';
async function report(type, id) {
  const reason = prompt('Why are you reporting this?');
  if (!reason || !reason.trim()) return;
  await ok(sb.from('reports').insert({ target_type: type, target_id: String(id), reason: reason.trim().slice(0, 500) }));
  alert('Thank you. We will check it.');
}
async function toggle(table, post, button) {
  const on = button.classList.contains('on');
  if (on) await ok(sb.from(table).delete().eq('post_id', post.id).eq('user_id', me.id));
  else await ok(sb.from(table).insert({ post_id: post.id }));
  button.classList.toggle('on', !on);
}
async function comments(post, box) {
  const rows = await ok(sb.from('comments').select('*, author:profiles!comments_user_id_fkey(id,name,avatar)').eq('post_id', post.id).order('created_at'));
  const input = field('Write a comment');
  box.replaceChildren(...rows.map(c => el('div', 'comment', btn(el('b', '', c.author.name), () => go('profile', c.author.id), ''), ': ' + c.body + ' ',
    c.user_id === me.id || me.is_admin ? btn('Delete', safe(async () => { await ok(sb.from('comments').delete().eq('id', c.id)); await comments(post, box); }), 'muted')
                        : btn('Report', safe(() => report('comment', c.id)), 'muted'))),
    input, btn('Send', safe(async () => {
      const body = input.value.trim(); if (!body) return;
      await ok(sb.from('comments').insert({ post_id: post.id, body })); await comments(post, box);
    })));
}
function actions(p, box) {
  const likes = p.likes.length, liked = p.likes.some(l => l.user_id === me.id);
  const like = btn('', safe(async () => { const was = like.classList.contains('on'); await toggle('likes', p, like); count += was ? -1 : 1; like.textContent = '👍 ' + count; }), liked ? 'on' : '');
  let count = likes; like.textContent = '👍 ' + count; like.setAttribute('aria-label', 'Like');
  const talk = btn('💬 ' + (p.comments[0]?.count || 0), safe(async () => { box.hidden = !box.hidden; if (!box.hidden) await comments(p, box); }), '');
  const share = btn('↗', safe(async () => {
    const link = location.origin + location.pathname + '#post-' + p.id;
    if (navigator.share) await navigator.share({ title: 'Konect', url: link }).catch(() => {});
    else { await navigator.clipboard.writeText(link); alert('Link copied.'); }
  }), '');
  const fav = btn('🔖', safe(() => toggle('favorites', p, fav)), p.favorites.length ? 'on' : '');
  const more = p.user_id === me.id || me.is_admin
    ? btn('🗑', safe(async () => {
        if (!confirm('Delete this post?')) return;
        await ok(sb.from('posts').delete().eq('id', p.id));
        if (p.media.length) await sb.storage.from('media').remove(p.media.map(m => m.path));
        go(current.page, current.arg);
      }), '')
    : btn('⚑', safe(() => report('post', p.id)), '');
  like.title = 'Like'; talk.title = 'Comment'; share.title = 'Share'; fav.title = 'Favorite'; more.title = p.user_id === me.id ? 'Delete' : 'Report';
  return [like, talk, share, fav, more];
}
function postCard(p) {
  const box = el('div'); box.hidden = true;
  return el('div', 'card', who(p.author, when(p.created_at)), p.body ? el('p', '', p.body) : null,
    p.media.length ? el('div', 'gallery', ...p.media.map(m => media(m, true))) : null,
    p.media.length > 1 ? el('div', 'muted', p.media.length + ' files, swipe for more') : null,
    el('div', 'actions', ...actions(p, box)), box);
}
function composer() {
  const text = field("What's on your mind?");
  const post = btn('Post', safe(async () => { if (!text.value.trim()) return; post.disabled = true; await createPost('post', text.value.trim(), []); }));
  return el('div', 'card', el('div', 'row', btn(face(me), () => go('profile', me.id), ''), el('div', 'grow', text),
    picker('🖼️', true, 'image/*,video/*', f => createPost('post', text.value.trim(), f), '')), post,
    el('div', 'muted', 'Posts and videos can be seen by people on Konect.'));
}
function viewStories(list, start) {
  const track = el('div', 'gallery');
  for (const p of list) track.append(media(p.media[0], true));
  const o = el('div', 'overlay');
  const name = el('b', 'grow'), del = btn('', safe(async () => {
    const p = list[at()];
    if (p.user_id !== me.id) return report('post', p.id);
    if (!confirm('Delete this?')) return;
    await ok(sb.from('posts').delete().eq('id', p.id)); await sb.storage.from('media').remove(p.media.map(m => m.path));
    o.remove(); go(current.page, current.arg);
  }), '');
  const at = () => Math.min(list.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
  const mark = () => { const p = list[at()]; name.textContent = `${p.author.name}  ${at() + 1}/${list.length}`; del.textContent = p.user_id === me.id ? '🗑' : '⚑'; };
  track.onscroll = mark; track.style.cssText = 'flex:1;min-height:0;margin:0';
  o.append(el('div', 'row card', name, del, btn('✕', () => o.remove(), '')), track);
  document.body.append(o); track.scrollLeft = start * track.clientWidth; mark();
}
function storyBar(list, kind, label) {
  const mine = el('div', 'story');
  if (me.avatar) mine.style.cssText = `background:url("${url(me.avatar)}") center/cover`;
  const bar = el('div', 'stories', picker('➕ ' + label, true, 'image/*,video/*', async files => {
    for (const f of files) { const m = await upload(f); await ok(sb.from('posts').insert({ kind, media: [m] })); }
    go(current.page, current.arg);
  }, 'story'));
  if (me.avatar) bar.firstChild.style.cssText = mine.style.cssText;
  list.filter(p => p.media.length).forEach((p, k, all) => {
    const s = el('div', 'story', media(p.media[0]), el('span', '', p.author.name));
    s.onclick = () => viewStories(all, k); bar.append(s);
  });
  return bar;
}

/* ---------- pages ---------- */
const pages = {
  async home(_, stale) {
    const day = new Date(Date.now() - 864e5).toISOString();
    const [stories, posts] = await Promise.all([
      ok(sb.from('posts').select(POST).eq('kind', 'story').gt('created_at', day).order('created_at', { ascending: false }).limit(50)),
      ok(sb.from('posts').select(POST).eq('kind', 'post').order('created_at', { ascending: false }).limit(40))]);
    if (stale()) return;
    add(composer(), storyBar(stories.filter(p => p.media.length), 'story', 'Create story'), ...posts.map(postCard));
    if (!posts.length) add(el('div', 'card', 'No posts yet. Share the first one.'));
  },

  async post(id, stale) {
    const p = await ok(sb.from('posts').select(POST).eq('id', id).maybeSingle());
    if (stale()) return;
    add(p ? postCard(p) : el('div', 'card', 'This post is not available.'));
  },

  async favorites(_, stale) {
    const rows = await ok(sb.from('favorites').select(`post:posts(${POST})`).eq('user_id', me.id));
    if (stale()) return;
    const list = rows.map(r => r.post).filter(Boolean);
    add(...list.map(postCard));
    if (!list.length) add(el('div', 'card', 'No favorites yet. Tap 🔖 on a post.'));
  },

  async reels(_, stale) {
    const list = (await ok(sb.from('posts').select(POST).eq('has_video', true).order('created_at', { ascending: false }).limit(30))).filter(p => p.media.some(m => m.type.startsWith('video')));
    if (stale()) return;
    $('view').className = 'full';
    if (!list.length) return add(el('div', 'card', 'No reels yet. Post a video from Home or Profile.'));
    const feed = el('div', 'reels');
    const watcher = new IntersectionObserver(es => es.forEach(e => {
      const v = e.target.querySelector('video');
      if (e.intersectionRatio > 0.6) v.play().catch(() => {}); else v.pause();
    }), { threshold: [0, 0.6, 1] });
    for (const p of list) {
      const v = media(p.media.find(m => m.type.startsWith('video')));
      v.loop = true; v.muted = muted;
      v.onclick = () => { if (muted) { muted = false; feed.querySelectorAll('video').forEach(x => x.muted = false); v.play(); } else if (v.paused) v.play(); else v.pause(); };
      const box = el('div', 'overlay'), inner = el('div'); box.style.cssText = 'top:35%;overflow:auto;padding:12px;background:#18191a'; box.hidden = true;
      box.append(btn("Close", () => box.style.display = "none", "btn grey"), inner);
      const [like, , share, fav, more] = actions(p, inner);
      const talk = btn('💬', safe(async () => { box.hidden = false; box.style.display = ''; await comments(p, inner); }), '');
      box.hidden = false; box.style.display = 'none';
      const slide = el('div', 'slide', v, el('div', 'side', like, talk, share, fav, more),
        el('div', 'info', who(p.author), p.body ? el('div', '', p.body) : null, el('div', 'muted', 'Tap video for sound')), box);
      feed.append(slide); watcher.observe(slide);
    }
    add(feed);
  },

  async chat(tab = 'Messages', stale) {
    const [links, msgs] = await Promise.all([
      ok(sb.from('friendships').select('*, a:profiles!friendships_requester_fkey(id,name,avatar), b:profiles!friendships_addressee_fkey(id,name,avatar)')),
      ok(sb.from('messages').select('*, from:profiles!messages_sender_fkey(id,name,avatar), to:profiles!messages_recipient_fkey(id,name,avatar)').order('created_at', { ascending: false }).limit(300))]);
    if (stale()) return;
    const other = f => f.requester === me.id ? f.b : f.a;
    const friends = links.filter(f => f.status === 'accepted').map(other);
    add(el('div', 'chips', ...['Messages', 'Friends'].map(t => btn(t, () => go('chat', t), t === tab ? 'on' : ''))));
    const msgButton = p => btn('💬', () => go('talk', p.id), '');
    if (tab === 'Messages') {
      const seen = new Map();
      for (const m of msgs) { const p = m.sender === me.id ? m.to : m.from; if (!seen.has(p.id)) seen.set(p.id, [p, (m.sender === me.id ? 'You: ' : '') + m.body.slice(0, 40)]); }
      for (const p of friends) if (!seen.has(p.id)) seen.set(p.id, [p, 'Say hello']);
      for (const [p, last] of seen.values()) add(el('div', 'card row', el('div', 'grow', who(p, last)), msgButton(p)));
      if (!seen.size) add(el('div', 'card', 'No chats yet. Find people under Friends.'));
      return;
    }
    const requests = links.filter(f => f.status === 'pending' && f.addressee === me.id);
    const sent = links.filter(f => f.status === 'pending' && f.requester === me.id);
    const drop = f => safe(async () => { await ok(sb.from('friendships').delete().eq('requester', f.requester).eq('addressee', f.addressee)); go('chat', 'Friends'); });
    const search = field('Search people by name'), results = el('div');
    search.oninput = () => { clearTimeout(search.t); search.t = setTimeout(safe(async () => {
      const q = search.value.trim().replace(/[%_\\]/g, '');
      const found = q.length < 2 ? [] : await ok(sb.from('profiles').select('id,name,avatar').ilike('name', `%${q}%`).neq('id', me.id).limit(20));
      results.replaceChildren(...found.map(p => el('div', 'card', who(p))));
    }), 300); };
    add(search, results);
    if (requests.length) add(el('h3', '', 'Friend requests'), ...requests.map(f => el('div', 'card', who(f.a), el('div', 'two',
      btn('Accept', safe(async () => { await ok(sb.from('friendships').update({ status: 'accepted' }).eq('requester', f.requester).eq('addressee', me.id)); go('chat', 'Friends'); })),
      btn('Delete', drop(f), 'btn grey')))));
    add(el('h3', '', `Your friends (${friends.length})`), ...links.filter(f => f.status === 'accepted').map(f => el('div', 'card row', el('div', 'grow', who(other(f))), msgButton(other(f)))));
    if (sent.length) add(el('h3', '', 'Requests you sent'), ...sent.map(f => el('div', 'card row', el('div', 'grow', who(f.b)), btn('Cancel', drop(f), ''))));
  },

  async talk(id, stale) {
    const [p, msgs] = await Promise.all([
      ok(sb.from('profiles').select('id,name,avatar').eq('id', id).single()),
      ok(sb.from('messages').select('*').or(`and(sender.eq.${me.id},recipient.eq.${id}),and(sender.eq.${id},recipient.eq.${me.id})`).order('created_at', { ascending: false }).limit(100))]);
    if (stale()) return;
    chatWith = id; $('title').textContent = p.name;
    const list = el('div');
    const show = m => { const b = el('div', 'msg' + (m.sender === me.id ? ' me' : ''), m.body); b.dataset.id = m.id;
      if (list.querySelector(`[data-id="${Number(m.id)}"]`)) return;
      if (m.sender !== me.id) { b.title = 'Hold to report'; b.oncontextmenu = e => { e.preventDefault(); safe(report)('message', m.id); }; }
      list.append(b); $('view').scrollTop = 1e9; };
    pages.talk.show = show;
    const input = field('Type a message');
    const send = safe(async () => { const body = input.value.trim(); if (!body) return; input.value = '';
      show(await ok(sb.from('messages').insert({ recipient: id, body }).select().single())); });
    input.onkeydown = e => { if (e.key === 'Enter') send(); };
    add(who(p, 'Tap the name to open the profile'), list, input, btn('Send', send));
    msgs.reverse().forEach(show);
  },

  async market(tab = 'Explore', stale) {
    add(el('div', 'chips', ...['Explore', 'Sell', 'Your listings', 'Saved'].map(t => btn(t, () => go('market', t), t === tab ? 'on' : ''))));
    if (tab === 'Sell') {
      const title = field('What are you selling?'), price = field('Price in US$', 'number'), town = field('Location'), about = field('Description', 'area'), kind = el('select'), note = el('div', 'muted');
      for (const [i, c] of ['Choose a category', ...CATEGORIES].entries()) { const o = el('option', '', c); o.value = i ? c : ''; kind.append(o); }
      let photo = null;
      const pick = picker('Add a product photo', false, 'image/*', async f => { photo = (await upload(f[0], 1200)).path; note.textContent = 'Photo added.'; });
      add(el('div', 'card', pick, note, title, kind, price, town, about, btn('List product', safe(async () => {
        const value = Number(price.value);
        if (!title.value.trim() || !kind.value || !(value > 0 || kind.value === 'Free')) throw new Error('Add a title, category and price.');
        await ok(sb.from('listings').insert({ title: title.value.trim(), category: kind.value, price: kind.value === 'Free' ? 0 : value, town: town.value.trim(), about: about.value.trim(), photo }));
        go('market', 'Your listings');
      }))));
      return;
    }
    let q = sb.from('listings').select('*, seller:profiles!listings_user_id_fkey(id,name,avatar)').order('created_at', { ascending: false }).limit(100);
    if (tab === 'Explore') q = q.eq('sold', false);
    if (tab === 'Your listings') q = q.eq('user_id', me.id);
    const rows = await ok(q);
    if (stale()) return;
    const saved = new Set(JSON.parse(localStorage.getItem('saved') || '[]'));
    const list = tab === 'Saved' ? rows.filter(r => saved.has(r.id)) : rows;
    const search = field('Search products'), cat = el('select'), grid = el('div', 'grid');
    for (const [i, c] of ['All categories', ...CATEGORIES].entries()) { const o = el('option', '', c); o.value = i ? c : ''; cat.append(o); }
    const open = r => {
      const star = btn(saved.has(r.id) ? 'Saved ✓' : 'Save item', () => { saved.has(r.id) ? saved.delete(r.id) : saved.add(r.id); localStorage.setItem('saved', JSON.stringify([...saved])); star.textContent = saved.has(r.id) ? 'Saved ✓' : 'Save item'; }, 'btn grey');
      const img = r.photo ? el('img', 'thumb') : null; if (img) { img.src = url(r.photo); img.alt = r.title; }
      const buttons = r.user_id === me.id
        ? [btn(r.sold ? 'Mark as available' : 'Mark as sold', safe(async () => { await ok(sb.from('listings').update({ sold: !r.sold }).eq('id', r.id)); go('market', tab); }))]
        : [btn('Message seller', () => go('talk', r.user_id)), btn('Report', safe(() => report('listing', r.id)), 'btn grey')];
      if (r.user_id === me.id || me.is_admin) buttons.push(btn('Delete', safe(async () => { if (!confirm('Delete this listing?')) return; await ok(sb.from('listings').delete().eq('id', r.id)); if (r.photo) await sb.storage.from('media').remove([r.photo]); go('market', tab); }), 'btn red'));
      $('view').replaceChildren(btn('‹ Back', () => go('market', tab), 'btn grey'), el('div', 'card', img, el('h3', '', r.title), el('b', '', 'US$' + Number(r.price).toFixed(2)), el('div', 'muted', r.category + (r.town ? ' · ' + r.town : '')), el('p', '', r.about), who(r.seller, 'Seller'), ...buttons, star));
    };
    const draw = () => {
      const f = search.value.toLowerCase();
      grid.replaceChildren(...list.filter(r => r.title.toLowerCase().includes(f) && (!cat.value || r.category === cat.value)).map(r => {
        const img = el(r.photo ? 'img' : 'div', 'thumb'); if (r.photo) { img.src = url(r.photo); img.alt = r.title; }
        return btn(el('div', '', img, el('b', '', `US$${Number(r.price)} · ${r.title}`), r.sold ? el('div', 'muted', 'Sold') : null), () => open(r), 'card');
      }));
      if (!grid.children.length) grid.append(el('div', 'muted', 'Nothing here yet.'));
    };
    search.oninput = cat.onchange = draw;
    add(search, cat, el('p'), grid); draw();
  },

  async profile(id = me.id, stale) {
    const mine = id === me.id;
    const [p, posts, links, highlights] = await Promise.all([
      ok(sb.from('profiles').select('*').eq('id', id).single()),
      ok(sb.from('posts').select(POST).eq('user_id', id).eq('kind', 'post').order('created_at', { ascending: false }).limit(50)),
      ok(sb.from('friendships').select('*, a:profiles!friendships_requester_fkey(id,name,avatar), b:profiles!friendships_addressee_fkey(id,name,avatar)')),
      ok(sb.from('posts').select(POST).eq('user_id', id).eq('kind', 'highlight').order('created_at', { ascending: false }).limit(30))]);
    if (stale()) return;
    $('title').textContent = p.name;
    const cover = el('div', 'cover'); if (p.cover) cover.style.backgroundImage = `url("${url(p.cover)}")`;
    add(el('div', 'card', cover, face(p, true), el('h3', '', p.name), el('div', 'muted', p.details.category || ''), el('p', '', p.bio)));
    const link = links.find(f => (f.requester === id && f.addressee === me.id) || (f.addressee === id && f.requester === me.id));
    if (mine) add(btn('My favorites', () => go('favorites'), 'btn grey'), btn('Edit profile', () => go('edit')), btn('Settings and safety', () => go('settings'), 'btn grey'));
    else {
      const pair = () => sb.from('friendships').delete().eq('requester', link.requester).eq('addressee', link.addressee);
      const again = () => go('profile', id);
      const friendButton = !link ? btn('Add friend', safe(async () => { await ok(sb.from('friendships').insert({ addressee: id })); again(); }))
        : link.status === 'accepted' ? btn('Unfriend', safe(async () => { await ok(pair()); again(); }), 'btn grey')
        : link.requester === me.id ? btn('Cancel request', safe(async () => { await ok(pair()); again(); }), 'btn grey')
        : btn('Accept request', safe(async () => { await ok(sb.from('friendships').update({ status: 'accepted' }).eq('requester', id).eq('addressee', me.id)); again(); }));
      add(el('div', 'two', btn('Message', () => go('talk', id)), friendButton),
        el('div', 'two', btn('Report', safe(() => report('user', id)), 'btn grey'), btn('Block', safe(async () => {
          if (!confirm(`Block ${p.name}?`)) return;
          if (link) await ok(pair());
          await ok(sb.from('blocks').insert({ blocked: id })); go('home');
        }), 'btn red')));
    }
    const d = p.details, glance = el('div', 'card', el('b', '', 'At a glance'));
    for (const [key, label] of DETAILS) if (d[key] && key !== 'category') glance.append(el('p', '', `${label}: ${d[key]}`));
    if (glance.children.length > 1) add(glance);
    if (mine) {
      const friends = links.filter(f => f.status === 'accepted').map(f => f.requester === me.id ? f.b : f.a);
      const tile = f => el('div', '', btn(face(f), () => go('profile', f.id), ''), el('div', '', f.name));
      const grid = el('div', 'friends', ...friends.slice(0, 4).map(tile));
      add(el('div', 'card', el('div', 'row', el('b', 'grow', `Friends (${friends.length})`), btn('See all', () => grid.replaceChildren(...friends.map(tile)), '')), grid));
    }
    if (mine) add(storyBar(highlights, 'highlight', 'Create highlight'));
    else if (highlights.length) { const b = storyBar(highlights, 'highlight', ''); b.firstChild.remove(); add(b); }
    add(el('h3', '', 'Posts'), mine ? composer() : null, ...posts.map(postCard));
    if (!posts.length) add(el('div', 'muted', 'No posts yet.'));
  },

  async edit(_, stale) {
    const [p, priv] = await Promise.all([ok(sb.from('profiles').select('*').eq('id', me.id).single()), ok(sb.from('private_details').select('data').eq('user_id', me.id).maybeSingle())]);
    if (stale()) return;
    const photo = (label, column, max) => picker(label, false, 'image/*', async f => {
      const m = await upload(f[0], max); await ok(sb.from('profiles').update({ [column]: m.path }).eq('id', me.id));
      me[column] = m.path; if (p[column]) await sb.storage.from('media').remove([p[column]]); p[column] = m.path; alert('Photo saved.');
    });
    const inputs = {};
    const make = (key, label, value, type) => { const i = field(label, type); i.value = value || ''; inputs[key] = i; return el('label', '', el('div', 'muted', label), i); };
    add(el('div', 'card', photo('Change profile photo', 'avatar', 500), photo('Change cover photo', 'cover', 1200),
      make('name', 'Name', p.name), make('bio', 'Bio', p.bio, 'area'),
      el('h3', '', 'Everyone on Konect can see'), ...DETAILS.map(([k, l]) => make(k, l, p.details[k])),
      el('h3', '', 'Only you can see'), ...PRIVATE.map(([k, l, t]) => make(k, l, priv?.data[k], t)),
      btn('Save', safe(async () => {
        const name = inputs.name.value.trim(); if (!name) throw new Error('Enter your name.');
        const pick = list => Object.fromEntries(list.map(([k]) => [k, inputs[k].value.trim()]).filter(([, v]) => v));
        await ok(sb.from('profiles').update({ name, bio: inputs.bio.value.trim(), details: pick(DETAILS) }).eq('id', me.id));
        await ok(sb.from('private_details').upsert({ user_id: me.id, data: pick(PRIVATE) }));
        me.name = name; go('profile');
      })), btn('Cancel', () => go('profile'), 'btn grey')));
  },

  async settings(_, stale) {
    const blocked = await ok(sb.from('blocks').select('blocked, p:profiles!blocks_blocked_fkey(name)'));
    const reports = me.is_admin ? await ok(sb.from('reports').select('*').order('created_at', { ascending: false }).limit(50)) : [];
    if (stale()) return;
    add(el('div', 'card', el('a', '', 'Terms of use'), el('br'), el('a', '', 'Privacy policy')));
    const [terms, privacy] = $('view').querySelectorAll('a'); terms.href = 'terms.html'; privacy.href = 'privacy.html';
    add(el('h3', '', 'Blocked people'), ...blocked.map(b => el('div', 'card row', el('b', 'grow', b.p.name), btn('Unblock', safe(async () => { await ok(sb.from('blocks').delete().eq('blocked', b.blocked)); go('settings'); }), ''))));
    if (!blocked.length) add(el('div', 'muted', 'Nobody is blocked.'));
    if (me.is_admin) add(el('h3', '', 'Reports (admin)'), ...reports.map(r => el('div', 'card', el('b', '', `${r.target_type} ${r.target_id}`), el('p', '', r.reason), el('div', 'muted', when(r.created_at)),
      r.target_type === 'post' ? btn('Open post', () => go('post', Number(r.target_id)), 'btn grey') : null,
      ['post', 'comment', 'listing'].includes(r.target_type) ? btn('Remove reported ' + r.target_type, safe(async () => { if (!confirm('Remove it?')) return; await ok(sb.from(r.target_type + 's').delete().eq('id', Number(r.target_id))); alert('Removed.'); }), 'btn red') : null)));
    add(btn('Log out', safe(async () => { await ok(sb.auth.signOut()); }), 'btn grey'), btn('Delete my account', safe(async () => {
      if (prompt('This removes your account and everything you posted. Type DELETE to confirm.') !== 'DELETE') return;
      for (;;) { const files = await ok(sb.storage.from('media').list(me.id, { limit: 100 })); if (!files.length) break; await ok(sb.storage.from('media').remove(files.map(f => `${me.id}/${f.name}`))); }
      await ok(sb.rpc('delete_me')); await sb.auth.signOut({ scope: 'local' }); location.reload();
    }), 'btn red'));
  }
};
const DETAILS = [['category','Category'],['city','Current city'],['hometown','Hometown'],['work','Work'],['education','Education'],['relationship','Relationship status'],['languages','Languages'],['hobbies','Hobbies'],['links','Website']];
const PRIVATE = [['phone','Phone number','tel'],['email','Contact email','email'],['birthday','Birthday','date']];

/* ---------- navigation ---------- */
const TABS = [['home','🏠','Home'],['chat','💬','Chat'],['reels','🎬','Reels'],['market','🛒','Market'],['profile','👤','Profile']];
let current = { page: 'home' };
function go(page, arg) {
  current = { page, arg }; chatWith = null;
  const mine = ++renderId, stale = () => mine !== renderId;
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  document.querySelectorAll('video').forEach(v => v.pause());
  $('view').replaceChildren(); $('view').className = ''; $('view').scrollTop = 0;
  $('title').textContent = TABS.find(t => t[0] === page)?.[2] || 'Konect';
  $('nav').hidden = false;
  $('nav').replaceChildren(...TABS.map(([k, icon, label]) => btn(el('div', '', el('span', '', icon), label), () => go(k), k === page ? 'on' : '')));
  pages[page](arg, stale).catch(e => { if (!stale()) add(el('div', 'card', 'Could not load. ' + (e.message || ''), btn('Try again', () => go(page, arg)))); });
}

/* ---------- login ---------- */
function authPage(mode = 'login') {
  renderId++; $('nav').hidden = true; $('view').className = ''; $('title').textContent = 'Konect';
  const name = field('Your name'), email = field('Email', 'email'), pass = field(mode === 'new' ? 'New password' : 'Password', 'password'), note = el('div', 'error');
  const agree = field('I agree', 'checkbox');
  const terms = el('a', '', 'Terms'), privacy = el('a', '', 'Privacy policy'); terms.href = 'terms.html'; privacy.href = 'privacy.html';
  const titles = { login: 'Log in', signup: 'Create account', forgot: 'Send reset email', new: 'Save new password' };
  const submit = btn(titles[mode], async () => {
    note.textContent = ''; submit.disabled = true;
    try {
      const e = email.value.trim(), password = pass.value;
      if (mode === 'login') await ok(sb.auth.signInWithPassword({ email: e, password }));
      if (mode === 'signup') {
        if (!name.value.trim()) throw new Error('Enter your name.');
        if (!agree.checked) throw new Error('Please accept the Terms to continue.');
        const data = await ok(sb.auth.signUp({ email: e, password, options: { data: { name: name.value.trim(), accepted_terms: new Date().toISOString() }, emailRedirectTo: location.origin + location.pathname } }));
        if (!data.session) note.textContent = 'Check your email and tap the link to finish.';
      }
      if (mode === 'forgot') { await ok(sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + location.pathname })); note.textContent = 'Check your email.'; }
      if (mode === 'new') { await ok(sb.auth.updateUser({ password })); go('home'); }
    } catch (err) { note.textContent = err.message; }
    submit.disabled = false;
  });
  $('view').replaceChildren(el('div', 'card', el('h3', '', titles[mode]),
    mode === 'signup' ? name : '', mode !== 'new' ? email : '', mode !== 'forgot' ? pass : '',
    mode === 'signup' ? el('p', '', agree, 'I am 13 or older and I accept the ', terms, ' and ', privacy, '.') : '',
    submit, note,
    mode === 'login' ? btn('Create a new account', () => authPage('signup'), 'btn grey') : btn('Back to log in', () => authPage('login'), 'btn grey'),
    mode === 'login' ? btn('Forgot password?', () => authPage('forgot'), 'btn grey') : ''));
}

/* ---------- start ---------- */
let entering = null;
async function enter(user) {
  // Sign-in can be announced twice at once, so only the first one may carry on.
  if ((me && me.id === user.id) || entering === user.id) return;
  entering = user.id;
  try {
    me = await ok(sb.from('profiles').select('*').eq('id', user.id).single());
  } finally { entering = null; }
  if (live) sb.removeChannel(live);
  live = sb.channel(`inbox-${Date.now()}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient=eq.${me.id}` }, ({ new: m }) => {
    if (m.sender === chatWith) pages.talk.show(m); else if (current.page === 'chat') go('chat', current.arg);
  }).subscribe();
  const shared = location.hash.match(/^#post-(\d+)$/);
  if (shared) go('post', Number(shared[1])); else go('home');
}
function start() {
  if (!SUPABASE_URL.startsWith('https://') || !window.supabase) {
    $('view').replaceChildren(el('div', 'card', window.supabase ? 'Setup needed: put your Supabase URL and key in config.js (see README).' : 'No connection. Check your internet and reload.'));
    return;
  }
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  let recovering = false;
  sb.auth.onAuthStateChange((event, session) => setTimeout(() => {   // setTimeout avoids a known deadlock in this library
    if (event === 'PASSWORD_RECOVERY') { recovering = true; authPage('new'); }
    else if (session && !recovering) enter(session.user).catch(fail);
    else if (!session) { me = null; if (live) { sb.removeChannel(live); live = null; } authPage(); }
    if (event === 'USER_UPDATED' && recovering) { recovering = false; enter(session.user).catch(fail); }
  }, 0));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
start();
