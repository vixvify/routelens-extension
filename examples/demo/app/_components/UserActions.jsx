'use client';
import { useState } from 'react';
import { loadUser, updateUser } from './users';
function ActionButton({ onClick, children }) {
  return <button onClick={onClick}>{children}</button>;
}

export default function UserActions({ id }) {
  const [status, setStatus] = useState('');
  async function request(action) {
    try {
      const result = await action(id);
      setStatus(result.ok ? 'Done' : 'Request failed');
    } catch {
      setStatus('Request failed');
    }
  }
  return (
    <div>
      <ActionButton onClick={() => request(loadUser)}>
        Load profile
      </ActionButton>
      <ActionButton onClick={() => request(updateUser)}>
        Update profile
      </ActionButton>
      <output>{status}</output>
    </div>
  );
}
