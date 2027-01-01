import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            padding: '48px 22px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            fontFamily: 'sans-serif',
            background: '#f3f6fb',
            color: '#0f172a',
          }}
        >
          <h2 style={{ margin: '0 0 8px' }}>界面加载遇到异常</h2>
          <p style={{ fontSize: 12.5, color: '#64748b', maxWidth: 320, wordBreak: 'break-all' }}>
            {this.state.error.message || '未知渲染错误'}
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button
              onClick={() => window.location.replace(`${window.location.pathname}?v=${Date.now()}`)}
              style={{
                background: '#2563eb',
                color: '#fff',
                border: 'none',
                borderRadius: 12,
                padding: '10px 18px',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              刷新重试
            </button>
            <button
              onClick={() => {
                localStorage.removeItem('lifeledger_pin_code');
                window.location.reload();
              }}
              style={{
                background: '#e2e8f0',
                color: '#0f172a',
                border: 'none',
                borderRadius: 12,
                padding: '10px 18px',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              解除隐私锁并重载
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
