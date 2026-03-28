import React, { useEffect } from 'react';
import '../../styles/global.css';

interface ErrorToastProps {
  message: string;
  onDismiss: () => void;
}

export function ErrorToast({ message, onDismiss }: ErrorToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 4000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div className="error-toast" onClick={onDismiss}>
      <span className="error-icon">⚠</span>
      <span>{message}</span>
    </div>
  );
}
