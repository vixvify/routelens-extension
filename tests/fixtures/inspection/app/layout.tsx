export default function Layout({ children }) {
  return <main>{children}</main>;
}
export const metadata = {
  title: { default: 'Directory', template: '%s | Directory' },
  description: 'Look up a team',
};
