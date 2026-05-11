export function PauseButton({
  isPaused,
  disabled,
  onToggle,
}: {
  isPaused: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className={`button ${isPaused ? "success" : "danger"}`}
    >
      {isPaused ? "Resume Agent" : "Emergency Pause"}
    </button>
  );
}
