import axios from 'axios';
export const load = () => fetch('/api/members?team=1');
export const save = () => axios.patch('/api/members', {});
