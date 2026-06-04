import { useState, useRef, useEffect } from 'react';

interface TimelineSliderProps {
  currentMinute: number;
  onMinuteChange: (minute: number) => void;
  duration?: number;
  availableMinutes?: number[];
}

export function TimelineSlider({ 
  currentMinute, 
  onMinuteChange, 
  duration = 90,
  availableMinutes = []
}: TimelineSliderProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const intervalRef = useRef<number | null>(null);

  // 清理定时器
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  const handlePlay = () => {
    if (isPlaying) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      let nextMinute = currentMinute + 1;
      intervalRef.current = window.setInterval(() => {
        if (nextMinute > duration) {
          setIsPlaying(false);
          if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          return;
        }
        onMinuteChange(nextMinute);
        nextMinute++;
      }, 500);
    }
  };

  // 计算有数据的分钟数的唯一集合
  const uniqueAvailableMinutes = Array.from(new Set(availableMinutes)).sort((a, b) => a - b);

  return (
    <div className="timeline-slider">
      <div className="timeline-header">
        <span className="current-time">{currentMinute}'</span>
        <button className="play-btn" onClick={handlePlay}>
          {isPlaying ? '⏸' : '▶'}
        </button>
      </div>
      
      <div className="slider-container">
        <input
          type="range"
          min={0}
          max={duration}
          value={currentMinute}
          onChange={(e) => onMinuteChange(parseInt(e.target.value))}
          className="slider"
        />
        
        {/* 有数据点的标记 */}
        <div className="data-markers">
          {uniqueAvailableMinutes.map(minute => (
            <div 
              key={minute}
              className="data-marker"
              style={{ 
                left: `${(minute / duration) * 100}%`,
                transform: 'translateX(-50%)'
              }}
              title={`第 ${minute} 分钟有数据`}
            />
          ))}
        </div>
      </div>
      
      <div className="timeline-markers">
        {[0, 15, 30, 45, 60, 75, 90].map(minute => (
          <span key={minute} className="marker">{minute}'</span>
        ))}
      </div>

      <style>{`
        .timeline-slider {
          padding: 4px 0;
          background: none;
        }
        
        .timeline-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
        }
        
        .current-time {
          font-size: 22px;
          font-family: var(--font-heading);
          letter-spacing: 2px;
          color: var(--text-primary);
        }
        
        .play-btn {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          background: rgba(46, 204, 113, 0.3);
          border: 1px solid rgba(46, 204, 113, 0.4);
          color: var(--primary-color);
          font-size: 13px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
        }
        
        .play-btn:hover {
          background: rgba(46, 204, 113, 0.5);
          box-shadow: 0 0 12px rgba(46, 204, 113, 0.3);
        }
        
        .slider-container {
          position: relative;
          margin-bottom: 6px;
        }
        
        .slider {
          width: 100%;
          height: 4px;
          -webkit-appearance: none;
          appearance: none;
          background: rgba(255, 255, 255, 0.08);
          border-radius: 2px;
          outline: none;
        }
        
        .slider::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 18px;
          height: 18px;
          background: var(--primary-color);
          border-radius: 50%;
          cursor: pointer;
          border: 2px solid var(--bg-primary);
          box-shadow: 0 0 8px rgba(46, 204, 113, 0.4);
          z-index: 10;
          position: relative;
        }
        
        .slider::-moz-range-thumb {
          width: 18px;
          height: 18px;
          background: var(--primary-color);
          border-radius: 50%;
          cursor: pointer;
          border: 2px solid var(--bg-primary);
        }
        
        .data-markers {
          position: absolute;
          top: 50%;
          left: 0;
          right: 0;
          height: 10px;
          transform: translateY(-50%);
          pointer-events: none;
        }
        
        .data-marker {
          position: absolute;
          width: 5px;
          height: 5px;
          background: var(--primary-color);
          border-radius: 50%;
          top: 50%;
          transform: translate(-50%, -50%);
          opacity: 0.5;
        }
        
        .timeline-markers {
          display: flex;
          justify-content: space-between;
        }
        
        .marker {
          font-size: 10px;
          color: rgba(255, 255, 255, 0.35);
          font-family: var(--font-heading);
        }
      `}</style>
    </div>
  );
}
