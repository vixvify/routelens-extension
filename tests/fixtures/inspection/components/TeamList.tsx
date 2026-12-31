'use client';
import { load } from './data';
export default function TeamList() {
  return <button onClick={load}>Load</button>;
}
