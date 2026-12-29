/** Before a meeting: what the screen will show, and what one press does. */
export function Preview() {
  return (
    <figure className="preview">
      <figcaption>What you will see</figcaption>
      <dl>
        <div>
          <dt className="hand">You signed</dt>
          <dd className="hand">
            We’re done in <u>14 weeks</u>.
          </dd>
        </div>
        <div>
          <dt>The room heard</dt>
          <dd>
            We finished in <mark>40 weeks</mark>.
          </dd>
        </div>
      </dl>
      <p>Press “Ask to say it again”, and your interpreter’s phone shows:</p>
      <p className="say">14 weeks, not 40 weeks.</p>
    </figure>
  )
}
