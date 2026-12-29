# Security

Report a vulnerability through [GitHub's private form](https://github.com/Marc-Dvci/spoken-for/security/advisories/new).

How the site handles what it is given:

- The Sign-Speak key stays on the server. A browser receives a secret that opens one call and expires after two minutes.
- Picture and sound go straight from the browser to Sign-Speak. The server never sees them.
- The interpreter's phone and the signer's screen meet in a room named by six random characters. It passes messages on, lets through only
  the known kinds and fields, and stores none.
- The recording used to replay a line stays in the signer's tab and disappears with it.
- Each session takes its minutes from a daily allowance before it opens, and one address can use at most 70% of it. The language model has a daily
  count of its own.
