import { getItemAsync, setItemAsync } from 'expo-secure-store';
import { getRandomBytes } from 'expo-crypto';
import { AnalyticsAuth } from './AnalyticsAuth';
export const analyticsAuth = new AnalyticsAuth({ get: getItemAsync, set: setItemAsync }, getRandomBytes);
export const createAnalyticsAuth = (accountId:string) => new AnalyticsAuth({get:getItemAsync,set:setItemAsync},getRandomBytes,Date.now,'cognitiveaid.analytics.v2.'+accountId);
