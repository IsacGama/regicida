import React, { useEffect } from 'react';
import '../../styles/global.css';

interface PhaseMessageProps {
  message: string;
  onDismiss: () => void;
}

export function PhaseMessage({ message, onDismiss }: PhaseMessageProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 3500);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div className="phase-message" onClick={onDismiss}>
      <span>{message}</span>
    </div>
  );
}
