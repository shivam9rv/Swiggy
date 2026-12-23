import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { Link, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { RestaurantCard } from '@/components/restaurant-card';
import { Banner, Button, Loading, Screen } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useLocationStore } from '@/lib/location';
import type { City, HomeData, Restaurant } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

export default function HomeScreen() {
  const router = useRouter();
  const { cityId, cityName, lat, lng, label, setCity, setCoords } = useLocationStore();
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    const [cities, home] = await Promise.all([
      api<City[]>('/cities'),
      api<HomeData>(`/home?lat=${lat}&lng=${lng}${cityId ? `&city_id=${cityId}` : ''}`),
    ]);
    return { cities, home };
  }, [cityId, lat, lng]);
  const { data, error, loading, reload } = useRemote(load);
  const cities = data?.cities || [];
  const home = data?.home || null;

  async function detectLocation() {
    const fallback = () =>
      setCoords('23.0225', '72.5714', 'LOCAL/DEV location fallback — using Ahmedabad city centre');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        fallback();
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      setCoords(String(pos.coords.latitude), String(pos.coords.longitude), 'Using your current delivery location');
    } catch {
      fallback();
    }
  }

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={Colors.brand} />}>
        <View style={styles.hero}>
          <Text style={styles.kicker}>Hungry? We route it.</Text>
          <Text style={styles.heroTitle}>Order from the best restaurants around {cityName}.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cityRow}>
            {(cities.length ? cities : [{ id: '', name: cityName, center_lat: lat, center_lng: lng }]).map((city) => (
              <Pressable
                key={city.id || city.name}
                onPress={() => city.id && setCity(city.id, city.name, city.center_lat, city.center_lng)}
                style={[styles.cityChip, cityId === city.id || (!cityId && city.name === cityName) ? styles.cityChipOn : null]}>
                <Text style={styles.cityChipText}>{city.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.searchRow}>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Search restaurants and dishes"
              placeholderTextColor={Colors.muted}
              style={styles.search}
              onSubmitEditing={() => router.push(`/restaurants?q=${encodeURIComponent(q)}`)}
            />
            <Button title="Search" variant="secondary" onPress={() => router.push(`/restaurants?q=${encodeURIComponent(q)}`)} />
          </View>
          <Button title="Detect delivery address" variant="secondary" onPress={detectLocation} />
          {label ? <Text style={styles.heroNote}>{label}</Text> : null}
        </View>

        {loading && !home ? <Loading label="Loading restaurants…" /> : null}
        {error ? <Banner>Could not load restaurants. {error}</Banner> : null}

        {home?.banners?.length ? (
          <View style={styles.section}>
            {home.banners.map((banner) => (
              <Link key={banner.id} href="/restaurants" asChild>
                <Pressable style={styles.bannerCard}>
                  <Image source={{ uri: banner.image_url }} style={styles.bannerImage} contentFit="cover" />
                  <View style={styles.bannerOverlay}>
                    <Text style={styles.bannerTitle}>{banner.title}</Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>
        ) : null}

        {home?.cuisines?.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Popular categories</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
              {home.cuisines.map((cuisine) => (
                <Link key={cuisine.id} href={`/restaurants?cuisine=${cuisine.slug}`} asChild>
                  <Pressable style={styles.cuisine}>
                    <Image source={{ uri: cuisine.image_url || '' }} style={styles.cuisineImage} contentFit="cover" />
                    <Text style={styles.cuisineName}>{cuisine.name}</Text>
                  </Pressable>
                </Link>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <RestaurantSection title="Popular restaurants" items={home?.popular} />
        <RestaurantSection title="Top rated" items={home?.top_rated} />
        <RestaurantSection title="Nearby restaurants" items={home?.nearby} />
        <RestaurantSection title="Exclusive offers" items={home?.offers} />
        <RestaurantSection title="Featured restaurants" items={home?.featured} />
        {home?.recently_viewed?.length ? <RestaurantSection title="Recently viewed" items={home.recently_viewed} /> : null}

        {home?.trending_dishes?.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Trending dishes</Text>
            {home.trending_dishes.map((dish) => (
              <Link key={dish.id} href={`/restaurants/${dish.restaurant_id}`} asChild>
                <Pressable style={styles.dish}>
                  <Image source={{ uri: dish.images?.[0]?.url || '' }} style={styles.dishImage} contentFit="cover" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dishName}>{dish.name}</Text>
                    <Text style={styles.muted}>{rupees(dish.discounted_price || dish.price)}</Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function RestaurantSection({ title, items }: { title: string; items?: Restaurant[] }) {
  if (!items?.length) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {items.map((restaurant) => (
        <RestaurantCard key={`${title}-${restaurant.id}`} restaurant={restaurant} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.lg, paddingBottom: 40 },
  hero: { backgroundColor: Colors.brand, borderRadius: Radius.xl, padding: Spacing.lg, gap: Spacing.sm },
  kicker: { color: Colors.white, textTransform: 'uppercase', letterSpacing: 1, fontSize: 12 },
  heroTitle: { color: Colors.white, fontSize: 26, fontWeight: '700' },
  cityRow: { gap: 8, paddingVertical: 4 },
  cityChip: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  cityChipOn: { backgroundColor: Colors.white },
  cityChipText: { color: Colors.text, fontWeight: '600' },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  search: { flex: 1, backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text },
  heroNote: { color: 'rgba(255,255,255,0.9)', fontSize: 13 },
  section: { gap: Spacing.sm },
  sectionTitle: { fontSize: 22, fontWeight: '700', color: Colors.text },
  bannerCard: { borderRadius: Radius.lg, overflow: 'hidden', height: 140 },
  bannerImage: { ...StyleSheet.absoluteFill },
  bannerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end', padding: Spacing.md },
  bannerTitle: { color: Colors.white, fontSize: 22, fontWeight: '700' },
  hList: { gap: 10 },
  cuisine: { width: 110, backgroundColor: Colors.white, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border },
  cuisineImage: { height: 72, width: '100%', backgroundColor: '#FED7AA' },
  cuisineName: { textAlign: 'center', padding: 8, fontWeight: '600', color: Colors.text },
  dish: { flexDirection: 'row', gap: 12, backgroundColor: Colors.white, borderRadius: Radius.md, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border },
  dishImage: { width: 88, height: 72, backgroundColor: '#FED7AA' },
  dishName: { fontWeight: '600', color: Colors.text, marginTop: 10 },
  muted: { color: Colors.muted },
});
