import React from "react";
import { SentinelConfigAccount } from "../lib/types";

interface Props {
  config: SentinelConfigAccount;
}

export const VaultStats: React.FC<Props> = ({ config }) => {
  const usagePercent = Math.min(
    (config.dailySpentSoFar / config.dailySpendLimit) * 100,
    100
  );

  const getProgressColor = () => {
    if (usagePercent > 85) return "red";
    if (usagePercent > 60) return "orange";
    return "green";
  };

  return (
    <div className="stats-grid">
      <div className="panel">
        <h3 className="panel-title muted">Daily Spend Limit</h3>
        <p className="title">
          {(config.dailySpendLimit / 1e9).toFixed(2)} SOL
        </p>
        <div>
          <div className="row muted">
            <span>Used: {(config.dailySpentSoFar / 1e9).toFixed(4)} SOL</span>
            <span>{usagePercent.toFixed(1)}%</span>
          </div>
          <div className="progress">
            <div
              className={`progress-fill ${getProgressColor()}`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="panel">
        <h3 className="panel-title muted">System Status</h3>
        <p className="title">{config.isPaused ? "Emergency Paused" : "Agent Active"}</p>
        <div className="row muted">
          <span>Executed: {config.totalIntentsExecuted}</span>
          <span>Blocked: {config.totalIntentsBlocked}</span>
        </div>
      </div>
    </div>
  );
};
