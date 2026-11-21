/** Fixed animated backdrop: drifting colour blobs, a fading grid and film grain. Pure CSS. */
export function AuroraBackground() {
  return (
    <div className="aurora" aria-hidden>
      <div className="aurora__blob aurora__blob--1" />
      <div className="aurora__blob aurora__blob--2" />
      <div className="aurora__blob aurora__blob--3" />
      <div className="aurora__grid" />
      <div className="aurora__noise" />
    </div>
  );
}
