import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { LocationProvider } from '@/lib/location';
import { ToastProvider } from '@/lib/toast';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { hydrated } = useAuth();

  useEffect(() => {
    if (hydrated) SplashScreen.hideAsync();
  }, [hydrated]);

  if (!hydrated) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF7ED' } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="restaurants/[id]" />
        <Stack.Screen name="orders/[id]" />
        <Stack.Screen name="checkout" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <LocationProvider>
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </LocationProvider>
    </AuthProvider>
  );
}
