import React, { useEffect, useState } from 'react';
import { TodoWidget } from './widgets/TodoWidget';
import { CalendarWidget } from './widgets/CalendarWidget';
import { ManagerWindow } from './widgets/ManagerWindow';

function getRoute(): 'todo' | 'calendar' | 'manager' {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'calendar') return 'calendar';
  if (hash === 'manager') return 'manager';
  return 'todo';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<'todo' | 'calendar' | 'manager'>(getRoute);

  useEffect(() => {
    const onHash = () => setRoute(getRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (route === 'calendar') return <CalendarWidget />;
  if (route === 'manager') return <ManagerWindow />;
  return <TodoWidget />;
};

export default App;
