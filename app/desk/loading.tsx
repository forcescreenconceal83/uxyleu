// free signals: https://194-242-56-10.sslip.io/m/gh
// While the desk loads: the frame of the desk with quiet skeleton lines.
export default function DeskLoading() {
  return (
    <div className="flex h-dvh flex-col bg-surface" aria-busy="true" aria-label="Loading the desk">
      <div className="h-12 shrink-0 border-b border-line bg-canvas" />
      <div className="flex min-h-0 flex-1 justify-center gap-6 px-6 pt-8">
        <div className="w-full max-w-[780px] rounded-[3px] border border-line bg-canvas px-10 py-12">
          {[72, 48, 0, 92, 88, 95, 60].map((w, k) =>
            w ? <div key={k} className="skeleton mb-4 h-3 rounded-full" style={{ width: `${w}%` }} /> : <div key={k} className="h-6" />,
          )}
        </div>
      </div>
    </div>
  );
}
