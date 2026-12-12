import { openDatabaseSync } from 'expo-sqlite';
import { Repository } from './Repository';
export function getRepository(accountId:string) {
  if(!accountId)throw new Error('A verified account is required.');
  const repository=new Repository(openDatabaseSync('cognitiveaid.db'),accountId);
  repository.recoverInterrupted();return repository;
}
