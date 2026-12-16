import { Redirect } from 'expo-router';

// The chat stays full screen, including when opened through a /bar link.
export default function Bar() {
  return <Redirect href="/chat"/>;
}
