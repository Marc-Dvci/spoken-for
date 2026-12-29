/** Shown when the computer can't keep up with the camera, so the signer knows why a line may come back wrong. */
export const TooFew = () => (
  <p className="problem" role="status">
    Your computer is sending too few pictures a second, so signs may be misread. Close other programs or tabs.
  </p>
)
