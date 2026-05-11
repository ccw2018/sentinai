import { FormEvent } from "react";

export interface ConfigFormValue {
  agent: string;
  dailyLimitSol: string;
  maxSlippageBps: string;
  whitelist: string;
}

export function ConfigPanel({
  value,
  disabled,
  submitLabel,
  onChange,
  onSubmit,
}: {
  value: ConfigFormValue;
  disabled?: boolean;
  submitLabel?: string;
  onChange: (value: ConfigFormValue) => void;
  onSubmit: (value: ConfigFormValue) => Promise<void> | void;
}) {
  function update<K extends keyof ConfigFormValue>(key: K, next: ConfigFormValue[K]) {
    onChange({ ...value, [key]: next });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSubmit(value);
  }

  return (
    <form className="panel form-grid" onSubmit={handleSubmit}>
      <h2 className="panel-title">Guard Configuration</h2>
      <div className="field">
        <label htmlFor="agent">Agent public key</label>
        <input
          id="agent"
          className="input mono"
          value={value.agent}
          onChange={(event) => update("agent", event.target.value)}
          placeholder="AI agent wallet"
        />
      </div>
      <div className="field">
        <label htmlFor="daily-limit">Daily limit (SOL)</label>
        <input
          id="daily-limit"
          className="input"
          inputMode="decimal"
          value={value.dailyLimitSol}
          onChange={(event) => update("dailyLimitSol", event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="slippage">Max slippage (bps)</label>
        <input
          id="slippage"
          className="input"
          inputMode="numeric"
          value={value.maxSlippageBps}
          onChange={(event) => update("maxSlippageBps", event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="whitelist">Whitelisted programs</label>
        <textarea
          id="whitelist"
          className="input mono"
          rows={5}
          value={value.whitelist}
          onChange={(event) => update("whitelist", event.target.value)}
          placeholder="One program id per line"
        />
      </div>
      <button className="button" type="submit" disabled={disabled}>
        {submitLabel ?? "Save Configuration"}
      </button>
    </form>
  );
}
