'use client';
import { useState } from 'react';
import { loadUser, updateUser } from './users';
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
      <button onClick={() => request(loadUser)}>Load profile</button>
      <button onClick={() => request(updateUser)}>Update profile</button>
      <output>{status}</output>
    </div>
  );
}
