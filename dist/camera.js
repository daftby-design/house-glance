// Live camera pictures: a direct video link first, and a plain moving picture if that doesn't start within a few seconds.
// Returns a function that stops it.
export function play(home, camera, box, caption) {
  const { hass } = home;
  const id = camera.entity;
  const state = home.raw(id);
  const say = (text, on) => {
    caption.textContent = text;
    caption.className = on ? 'on' : '';
  };
  const words = (text) => {
    const e = document.createElement('em');
    e.textContent = text;
    box.replaceChildren(e);
  };
  if (!state || state.state === 'unavailable') {
    words('This camera isn’t answering right now.');
    say('Offline');
    return () => {};
  }
  let over = false;
  let playing = false;
  let plain = false;
  let link;
  let unsubscribe;
  let session;
  let timer;
  const waiting = [];
  const img = new Image();
  img.alt = `${camera.name} camera`;
  words('Connecting…');
  say('Connecting…');

  const showPlain = () => {
    if (over || playing || plain) return;
    plain = true;
    link?.close();
    unsubscribe?.();
    box.querySelector('video')?.remove();
    box.append(img);
    img.onload = () => !over && say('Live', true);
    img.onerror = () => {
      if (over) return;
      words('The picture didn’t load. Tap away and try again.');
      say('Offline');
    };
    img.src = `/api/camera_proxy_stream/${id}?token=${encodeURIComponent(state.attributes.access_token)}`;
  };

  (async () => {
    const can = await hass.callWS({ type: 'camera/capabilities', entity_id: id });
    if (over) return;
    if (!can.frontend_stream_types?.includes('web_rtc') || !window.RTCPeerConnection) return showPlain();
    const config = await hass.callWS({ type: 'camera/webrtc/get_client_config', entity_id: id });
    if (over) return;
    link = new RTCPeerConnection(config.configuration);
    if (config.dataChannel) link.createDataChannel(config.dataChannel);
    const video = document.createElement('video');
    video.muted = video.autoplay = video.playsInline = true;
    const stream = new MediaStream();
    video.srcObject = stream;
    link.ontrack = (e) => stream.addTrack(e.track);
    video.onplaying = () => {
      if (over || plain || !video.videoWidth) return;
      playing = true;
      clearTimeout(timer);
      say('Live', true);
    };
    box.append(video);
    link.addTransceiver('audio', { direction: 'recvonly' });
    link.addTransceiver('video', { direction: 'recvonly' });
    const send = (c) => hass.callWS({ type: 'camera/webrtc/candidate', entity_id: id, session_id: session, candidate: c.toJSON() }).catch(() => {});
    link.onicecandidate = (e) => {
      if (!e.candidate?.candidate) return;
      if (session) send(e.candidate);
      else waiting.push(e.candidate);
    };
    await link.setLocalDescription(await link.createOffer());
    if (over) return;
    timer = setTimeout(showPlain, 7000);
    unsubscribe = await hass.connection.subscribeMessage(
      (m) => {
        if (over || plain) return;
        if (m.type === 'session') {
          session = m.session_id;
          waiting.splice(0).forEach(send);
        } else if (m.type === 'answer') link.setRemoteDescription({ type: 'answer', sdp: m.answer }).catch(showPlain);
        else if (m.type === 'candidate') link.addIceCandidate(typeof m.candidate === 'string' ? { candidate: m.candidate, sdpMLineIndex: 0 } : m.candidate).catch(() => {});
        else if (m.type === 'error') showPlain();
      },
      { type: 'camera/webrtc/offer', entity_id: id, offer: link.localDescription.sdp },
    );
    if (over || plain) unsubscribe();
  })().catch((e) => {
    console.warn('House at a glance: camera', e);
    showPlain();
  });

  return () => {
    over = true;
    clearTimeout(timer);
    link?.close();
    unsubscribe?.();
    img.onload = img.onerror = null;
    img.removeAttribute('src');
  };
}
