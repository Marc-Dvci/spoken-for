# What a real session looks like

Measured on Sign-Speak calls on 29 December 2026, from a home connection in France, with IRIS 5 Gaze.

## One call, two clocks

The camera and the microphone travel in one WebRTC call ([`call.ts`](../src/live/call.ts)). The browser opens it with a one-use secret from the
server, so the key stays where it is, and picture and sound go straight to Sign-Speak.

The API dates signing from the start of recognition and speech from the start of the call's sound. [`reader.ts`](../src/live/reader.ts) puts both on
the clock of the call: the first from the `slr.started` event, the second from the shortest delay seen between the end of a spoken line and the
arrival of its text.

## Only locked lines count

While somebody signs, IRIS 5 sends drafts about twice a second. A draft can say something else entirely, so the screen shows that signing
is going on and waits. In three meetings of six lines each on the public site, a line locked 5 seconds after it was signed at the median, and between 2
and 11. The room's words were on screen one second after they were spoken.

A segment locks phrase by phrase and can stop in the middle of a sentence. [`sentences.ts`](../src/live/sentences.ts) joins the pieces again before
anything is compared.

A locked segment is also dated from the end of the one before it, rest included. Sign Activity Detection tells when the hands really came up, and that
is what the strip draws.

## Sharp from the first frame

WebRTC starts carefully: a browser sends a small, blurred picture for the first seconds, which is when a short sentence is signed. "I don't want to
move" came back as "I really want to move". [`fast-start.ts`](../src/live/fast-start.ts) asks for 640 x 480 and a start at 2 Mbit/s, and all
six test readings then came out right.

The page also counts the pictures it sends. Under 15 a second for three seconds, it tells the signer that the computer is too busy and that lines may
be misread ([`picture-rate.ts`](../src/live/picture-rate.ts)).

## Silence ends a line

Speech recognition closes a line once it has heard the pause after it. When a page plays a voice into the call and the clip ends, the browser stops
sending sound, and that pause never arrives. [`Alone.tsx`](../src/ui/Alone.tsx) keeps a silent source running, and the finished line comes back
within a second of the voice.

## Pairing a voice with a line

An interpreter speaks a little after the hands, sometimes a little before the line is finished. A spoken line can belong to a signed one from a second
before it starts to nine seconds after it ends ([`session.ts`](../src/core/session.ts)). The language model picks among those. A line is called "not
said" after nine seconds, or 24 if somebody is still speaking, and never with an answer pending.

The model runs near its own servers, and a second request leaves if the first has not answered after 1.2 seconds. 24 calls in a row from the site
took 0.77 seconds at the median and 0.98 at the longest. If it is away, the page goes on with the fixed rules.

## The avatar, one line at a time

"See it signed" asks for a clip of one heard line and has it in about five seconds. It is a request of its own, so the meeting's call carries only the
camera and the microphone, and the room's words stay one second behind the voice from the first line to the last. With the avatar inside the same
call, that delay grew to 15 seconds and more by the end of a meeting.

## Browsers

The example, a repaired line, the clips and a real call on the solo page work in Chrome, Firefox and WebKit, the engine
of Safari. On the solo page the app's own voice goes into the call. If it arrives garbled or not at all, as it did in WebKit on Linux, the same clip
goes to `POST /audio/transcriptions` and is written down in about two seconds.
