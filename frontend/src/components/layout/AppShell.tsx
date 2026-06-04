import type { ReactNode } from 'react';
import { TopBar } from './TopBar';
import { SidePanel } from './SidePanel';

interface AppShellProps {
  children: ReactNode;
  matches: any[];
  selectedMatch: any;
  onSelectMatch: (match: any) => void;
}

export function AppShell({ children, matches, selectedMatch, onSelectMatch }: AppShellProps) {
  return (
    <div className="app-container">
      <SidePanel 
        matches={matches} 
        selectedMatch={selectedMatch} 
        onSelectMatch={onSelectMatch}
      />
      <div className="main-content">
        <TopBar />
        <div className="content-area">
          {children}
        </div>
      </div>
    </div>
  );
}
