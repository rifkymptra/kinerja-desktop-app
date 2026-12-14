import React, { useEffect, useState } from 'react';
import { TodoWidget } from './widgets/TodoWidget';
import { CalendarWidget } from './widgets/CalendarWidget';
import { ManagerWindow } from './widgets/ManagerWindow';
import { PetWidget } from './widgets/PetWidget';

function getRoute(): 'todo' | 'calendar' | 'manager' | 'pet' {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'calendar') return 'calendar';
  if (hash === 'manager') return 'manager';
  if (hash === 'pet') return 'pet';
  return 'todo';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<'todo' | 'calendar' | 'manager' | 'pet'>(getRoute);

  useEffect(() => {
    const onHash = () => setRoute(getRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (route === 'calendar') return <CalendarWidget />;
  if (route === 'manager') return <ManagerWindow />;
  if (route === 'pet') return <PetWidget />;
  return <TodoWidget />;
};

export default App;
