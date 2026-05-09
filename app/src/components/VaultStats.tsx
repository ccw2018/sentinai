import React from 'react';
import { SentinelConfigAccount } from '../lib/types';

interface Props {
  config: SentinelConfigAccount;
}

export const VaultStats: React.FC<Props> = ({ config }) => {
  // 计算进度百分比
  const usagePercent = Math.min(
    (config.dailySpentSoFar / config.dailySpendLimit) * 100,
    100
  );

  // 根据进度改变颜色
  const getProgressColor = () => {
    if (usagePercent > 85) return "bg-red-500";
    if (usagePercent > 60) return "bg-orange-500";
    return "bg-green-500";
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
      <div className="bg-gray-800 p-6 rounded-2xl shadow-xl border border-gray-700">
        <h3 className="text-gray-400 text-sm font-medium">Daily Spend Limit</h3>
        <p className="text-2xl font-bold text-white mt-1">
          {(config.dailySpendLimit / 1e9).toFixed(2)} SOL
        </p>
        
        <div className="mt-4">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-gray-400">Used: {(config.dailySpentSoFar / 1e9).toFixed(4)} SOL</span>
            <span className="text-gray-300">{usagePercent.toFixed(1)}%</span>
          </div>
          <div className="w-full bg-gray-900 rounded-full h-2.5">
            <div 
              className={`h-2.5 rounded-full transition-all duration-500 ${getProgressColor()}`}
              style={{ width: `${usagePercent}%` }}
            ></div>
          </div>
        </div>
      </div>

      <div className="bg-gray-800 p-6 rounded-2xl shadow-xl border border-gray-700">
        <h3 className="text-gray-400 text-sm font-medium">System Status</h3>
        <div className="flex items-center mt-2">
          <div className={`h-3 w-3 rounded-full mr-2 ${config.isPaused ? 'bg-red-500 animate-pulse' : 'bg-green-500'}`}></div>
          <p className="text-xl font-semibold text-white">
            {config.isPaused ? 'Emergency Paused' : 'Agent Active'}
          </p>
        </div>
        <div className="mt-4 flex gap-4 text-xs text-gray-500">
          <div>Executed: <span className="text-gray-300">{config.totalIntentsExecuted}</span></div>
          <div>Blocked: <span className="text-gray-300">{config.totalIntentsBlocked}</span></div>
        </div>
      </div>
    </div>
  );
};