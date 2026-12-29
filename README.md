# Spoken For

**Spoken For shows a Deaf signer what their interpreter says for them, next to what they signed, while there is still time to say it again.**

[![Tests](https://github.com/Marc-Dvci/spoken-for/actions/workflows/tests.yml/badge.svg)](https://github.com/Marc-Dvci/spoken-for/actions/workflows/tests.yml)
[![CodeQL](https://github.com/Marc-Dvci/spoken-for/actions/workflows/codeql.yml/badge.svg)](https://github.com/Marc-Dvci/spoken-for/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Open the site](https://img.shields.io/badge/site-spoken--for.pages.dev-1740d1)](https://spoken-for.pages.dev/?at=22)

[![Watch the film, 2 minutes 33 seconds](docs/film_thumbnail.jpg)](https://youtu.be/kua1-FeU54w)

In audits in the financial sector, a note written on the day counts for more than anything remembered later. A signed meeting deserves the
same: both sides of it on one screen, while everybody who was there can still put a line right.

| Open it                                                     | Made for                                                     | Built with                                                                             | On 48 sentences it had never seen                                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [spoken-for.pages.dev](https://spoken-for.pages.dev/?at=22) | [The IRIS 5 Hackathon](https://www.sign-speak.com/hackathon) | Sign-Speak API: IRIS 5 Gaze and speech recognition in one call, and the signing avatar | Every changed number, day and "not" caught, 33 of 33. Right on 89% of all 177 spoken versions |

[For judges](#for-judges) · [See it work](#see-it-work) · [The problem](#the-problem) · [How it works](#how-it-works) · [Results](#results) ·
[Run it](#run-it)

## For judges

| Criterion                    | Where to look                                                                                                                                                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Impact on the Deaf community | [The problem](#the-problem), in the words of a Deaf academic. The signer stays in charge: they know what they signed, and every action is theirs                                                                                                                      |
| Technical implementation     | [How Sign-Speak is used](#how-sign-speak-is-used), [the call](src/live/call.ts), [the reader](src/live/reader.ts), [the evaluation](docs/evaluation.md). To run the whole path alone, open [Try it yourself](https://spoken-for.pages.dev/alone) and press a sentence |
| Innovation                   | IRIS 5 checks a human voice instead of replacing one: [the comparison](src/core/verdict.ts)                                                                                                                                                                           |
| Accessibility and experience | Everything heard is on screen in large type, and any line can be seen signed. [Browser tests](e2e/pages.spec.ts) run axe-core on every page and check the layout at six window sizes                                                                                  |
| Demonstration                | [The film](https://youtu.be/kua1-FeU54w), 2 minutes 33 seconds. [The example](https://spoken-for.pages.dev/?at=22) opens on the moment 14 weeks becomes 40                                                                                                            |

## See it work

Dana signs in a yearly review. The upper lane of the strip is what her hands said, the lower lane is what the voice said, and a sentence that
nobody voiced leaves a hole.

![The example page. The strip shows "We're done in 14 weeks" in blue handwriting above "We finished in 40 weeks", with 40 weeks in red. Below it, each signed line stands beside what the room heard.](docs/screen-example.png)

One press sends the line to the interpreter's phone, worded the way a team partner would whisper it. When the room has heard the right words,
the line clears by itself.

<img src="docs/ask.gif" width="850" alt="Dana presses Ask to say it again. The interpreter's phone shows 14 weeks, not 40 weeks. The interpreter says it, and the line turns to: said again, heard as signed.">

## The problem

A Deaf person signs in a meeting and an interpreter speaks for them. Everyone else hears the result. The signer doesn't.

Maartje De Meulder is a Deaf academic who works with interpreters all the time. With one of hers, Andy Carmichael, she wrote that trusting a
rendition "is often a leap in the dark because we do not have a real-time mechanism to monitor how we are being interpreted".[^1] The two of
them wanted to know how one of her talks had been voiced, so they had the recording typed out, 6,300 words of it. He had done well. He had also
said "United Nations" where she had signed "United States".

It matters most when somebody is being judged. When 47 interpreters voiced the same Deaf applicant's job interview, their English often carried a
"sometimes", a "somewhat", an "I guess" or an "I think", and the study warns that these can make a bad impression.[^2] The applicant is the one
person in the room who can't know.

Spoken For gives the signer that view during the meeting. It also gives the interpreter something they rarely have when they work alone: a
partner who catches the slip, privately, and in time.

## How it works

![The signer is seen by the camera and the interpreter is heard by the microphone. One Sign-Speak call reads the signing with IRIS 5 Gaze and hears the voice. In the signer's browser a reader puts both on one clock, fixed rules compare them, and a language model's proposals pass a quote check. On request, Sign-Speak's avatar signs any line the room heard. A line to check goes to the interpreter's phone, and the interpreter says it again.](docs/architecture.png)

1. The camera and the microphone go to Sign-Speak in a single call. IRIS 5 Gaze reads the signing, speech recognition hears the room.
2. The big line on the screen is what the room is hearing right now. The strip and the list below it keep the two versions side by side.
3. Plain code compares each pair: numbers, days, "not", added hedges, and work that became smaller on the way ("I led" turned into "I helped
   with"). A language model says which spoken lines belong to which signed line, and may point at a change of meaning. Its word counts only when
   the words it quotes are really in the two lines.
4. A line worth checking makes the screen flash and the phone vibrate. The signer decides: ask for it again, or let it go.
5. After the meeting, both people go through the same list, and can save it as text.

Good interpreters use other words, and the app has to respect that. Here are two lines from the example, read by the same rules:

![Two lines from the example. "We're done in 14 weeks" was voiced as "We finished in 40 weeks": the rules see 14 against 40, and the interpreter's phone shows "14 weeks, not 40 weeks". "I don't want to move to another team" was voiced as "I'd rather stay on this team": same meaning, left alone.](docs/one-line.png)

The screen says "check", never "error". The signer knows what they signed, so when IRIS 5 misreads a line they see it at once, write what they
meant, and the correction goes back to Sign-Speak as feedback.

## How Sign-Speak is used

| Part of the API                                       | What it does here                                                                                                                                            | Why it is needed                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `POST /realtime/client_secrets` and `/realtime/calls` | [One WebRTC call](src/live/call.ts) carries the camera and the microphone                                                                                    | Signing and speech arrive in one session, so the page can put them on one clock and pair them |
| `iris.5.gaze`, continuous                             | Reads the signing [line by line](src/live/reader.ts) while the meeting goes on                                                                               | Only lines the model has locked are compared, because a draft can still say something else    |
| Sign Activity Detection                               | Dates the start of a line, and shows "signing" on the strip                                                                                                  | A locked segment is dated from the end of the one before it, rest included                    |
| Speech recognition in the same call                   | Hears what the interpreter tells the room                                                                                                                    | It keeps an added "I guess" or "maybe", which is exactly what the signer needs to see         |
| `POST /sign/generations`                              | "See it signed": the avatar signs any line the room heard, in about five seconds. It also signs the example, the sample sentences and "How it works, in ASL" | A signer can check a line in ASL instead of written English                                   |
| `POST /audio/speech`                                  | Says the sentence on the page where you try it alone                                                                                                         | It lets one person run the whole path                                                         |
| `POST /audio/transcriptions`                          | Writes that voice down when the call did not carry it clearly                                                                                                | The answer is always what speech recognition heard                                            |
| `POST /feedback`                                      | Sends the signer's own wording for a misread line                                                                                                            | The person who signed it is the best judge of it                                              |

[docs/live-session.md](docs/live-session.md) has what I measured on real calls: how long a line takes to lock, why the first two seconds of video
used to turn "I don't want to move" into "I really want to move", and the setting that fixed it.

## Results

I built a set of 72 signed lines from eight kinds of meetings, each with faithful spoken versions and versions with one thing changed. Every sentence was
signed by the avatar and read by IRIS 5 Gaze, and every spoken version was said aloud and heard by Sign-Speak's speech recognition. I tuned the
rules on 24 of the lines and scored the other 48 once.

![Each dot is one spoken version. All 33 changed numbers, days and "not" were caught. Over all 177 versions, 89% were judged right: added hedges 14 of 16, parts never said 14 of 17, work made smaller 11 of 15, and 85 of 96 good versions left alone.](docs/results.png)

`npm run eval` scores the recorded readings again without a key, and [a test](tests/evaluation.test.ts) fails if a figure moves.
[docs/evaluation.md](docs/evaluation.md) has the method and the figures for the rules alone.

The example on the site is one real call to Sign-Speak, made on 29 December 2026, and its verdicts come from the same engine as a meeting.

## Run it

> [!TIP]
> Nothing to install: [open the site](https://spoken-for.pages.dev/?at=22), or a ready environment in your browser:
> [![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/Marc-Dvci/spoken-for?quickstart=1)

|             | Command                  | Opens at              | Needs                                            |
| ----------- | ------------------------ | --------------------- | ------------------------------------------------ |
| The example | `docker compose up demo` | http://localhost:8080 | Nothing                                          |
| Everything  | `docker compose up app`  | http://localhost:8081 | `cp .dev.vars.example .dev.vars`, then your keys |

From source, with Node 22.18 or later:

```sh
npm ci
npm run dev           # http://localhost:5190, the example plays without keys
npm run dev:server    # in a second terminal, with your keys in .dev.vars: camera, meetings, the interpreter's phone
```

```sh
npm test              # 264 unit and server tests, no network, no keys
npm run e2e           # 35 browser tests (first: npx playwright install chromium)
npm run eval          # the held-out sentences
```

The tests run in a new random order each time in CI. They cover 99% of the lines and 94% of the branches of the comparison,
the reader and the server.

## Claims

| Claim                                                                             | Code                                | Test                                                                                   |
| --------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------- |
| A paraphrase that keeps the meaning is left alone                                 | [`verdict.ts`](src/core/verdict.ts) | [`example.test.ts`](tests/example.test.ts), [`verdict.test.ts`](tests/verdict.test.ts) |
| The model's word counts only when its quotes are in the lines                     | [`accept`](src/core/verdict.ts)     | [`verdict.test.ts`](tests/verdict.test.ts)                                             |
| A line counts as not said after nine seconds, or 24 if somebody is still speaking | [`expire`](src/core/session.ts)     | [`session.test.ts`](tests/session.test.ts)                                             |
| Drafts from IRIS 5 are never compared                                             | [`reader.ts`](src/live/reader.ts)   | [`reader.test.ts`](tests/reader.test.ts)                                               |
| The API key never reaches the browser                                             | [`openSession`](worker/index.ts)    | [`server.test.ts`](tests/worker/server.test.ts)                                        |
| The interpreter's phone gets only what the signer asks for                        | [`readMessage`](src/core/room.ts)   | [`room.test.ts`](tests/room.test.ts)                                                   |
| If the language model is away, the fixed rules carry on                           | [`judge`](src/core/verdict.ts)      | [`session.test.ts`](tests/session.test.ts)                                             |
| 33 of 33 changed numbers, days and "not" caught, 157 of 177 versions judged right | [`score.ts`](eval/score.ts)         | [`evaluation.test.ts`](tests/evaluation.test.ts)                                       |

## Layout

- `src/core/` the comparison: words, rules, the meeting engine. No clock, no network
- `src/live/` the Sign-Speak call, and the reader that turns its events into lines
- `src/ui/` the screens. `site/` the front door on Cloudflare Pages
- `worker/` the server: one-use secrets, the daily allowance, the language model, the interpreter's room
- `eval/` the sentences, the recorded readings and the scoring
- `docs/` the evaluation, the measurements on real calls, and the figures

[SECURITY.md](SECURITY.md) says what happens to pictures, sound and keys.

## License

[MIT](LICENSE).

[^1]: Maartje De Meulder and Andy Carmichael, [Acadeafic, 26 May 2020](https://acadeafic.org/2020/05/26/transcript/).

[^2]: [International Journal of Interpreter Education, volume 15, issue 1](https://open.clemson.edu/ijie/vol15/iss1/10/), abstract.
