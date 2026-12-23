import { Link, useSegments } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useLocationStore } from '@/lib/location';

export function CustomerHeader() {
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const inTabs = segments[0] === '(tabs)';
  const { user, hydrated, logout } = useAuth();
  const { cityName } = useLocationStore();

  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 8 }]}>
      <View style={styles.row}>
        <Link href="/" asChild>
          <Pressable>
            <Text style={styles.brand}>PlateRoute</Text>
          </Pressable>
        </Link>
        <Text style={styles.city}>Delivering to {cityName}</Text>
      </View>
      <View style={styles.nav}>
        {inTabs ? null : (
          <>
            <Link href="/restaurants" asChild>
              <Pressable>
                <Text style={styles.link}>Restaurants</Text>
              </Pressable>
            </Link>
            <Link href="/cart" asChild>
              <Pressable>
                <Text style={styles.link}>Cart</Text>
              </Pressable>
            </Link>
            <Link href="/orders" asChild>
              <Pressable>
                <Text style={styles.link}>Orders</Text>
              </Pressable>
            </Link>
          </>
        )}
        {!hydrated ? null : user ? (
          <>
            {inTabs ? null : (
              <Link href="/profile" asChild>
                <Pressable>
                  <Text style={styles.link}>Profile</Text>
                </Pressable>
              </Link>
            )}
            <Pressable onPress={() => logout()}>
              <Text style={styles.link}>Logout</Text>
            </Pressable>
          </>
        ) : (
          <Link href="/login" asChild>
            <Pressable style={styles.login}>
              <Text style={styles.loginText}>Login</Text>
            </Pressable>
          </Link>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
    gap: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontSize: 22, fontWeight: '700', color: Colors.brand },
  city: { color: Colors.muted, fontSize: 12 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  link: { color: Colors.text, fontWeight: '600' },
  login: { backgroundColor: Colors.brand, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  loginText: { color: Colors.white, fontWeight: '700' },
});
