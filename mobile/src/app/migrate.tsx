import { router } from 'expo-router';
import { Action, Body, Page, Title } from '../ui/common';

export default function PreviousResults() {
  return <Page><Title>Previous results</Title>
    <Body>Play a session with this account to start a new results history.</Body>
    <Action title="Home" onPress={() => router.replace('/')} />
  </Page>;
}
