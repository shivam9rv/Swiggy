import { Image } from 'expo-image';
import { Link, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { RestaurantCard } from '@/components/restaurant-card';
import { Banner, Chip, Loading, Screen, Title } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import type { Dish, Restaurant } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

export default function RestaurantsScreen() {
  const params = useLocalSearchParams<{ q?: string; cuisine?: string }>();
  const [q, setQ] = useState(params.q || '');
  const [cuisine, setCuisine] = useState(params.cuisine || '');
  const [sort, setSort] = useState('popularity');
  const [veg, setVeg] = useState('');
  const [minRating, setMinRating] = useState('');
  const [offers, setOffers] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxTime, setMaxTime] = useState('');

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (cuisine) sp.set('cuisine', cuisine);
    if (sort) sp.set('sort', sort);
    if (veg) sp.set('veg', veg);
    if (minRating) sp.set('min_rating', minRating);
    if (offers) sp.set('offers', offers);
    if (maxPrice) sp.set('max_cost_for_two', maxPrice);
    if (maxTime) sp.set('max_delivery_minutes', maxTime);
    return sp.toString();
  }, [q, cuisine, sort, veg, minRating, offers, maxPrice, maxTime]);

  const load = useCallback(async () => {
    const [restaurants, cuisines] = await Promise.all([
      api<Restaurant[]>(`/restaurants?${query}`),
      api<{ slug: string; name: string }[]>('/cuisines'),
    ]);
    const dishes = q.trim().length > 1 ? await api<Dish[]>(`/search/dishes?q=${encodeURIComponent(q)}`) : [];
    return { restaurants, cuisines, dishes };
  }, [q, query]);
  const { data, error, loading } = useRemote(load);
  const restaurants = data?.restaurants || null;
  const cuisines = data?.cuisines || [];
  const dishes = data?.dishes || [];

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Restaurants</Title>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search"
          placeholderTextColor={Colors.muted}
          style={styles.search}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="All cuisines" selected={!cuisine} onPress={() => setCuisine('')} />
          {cuisines.map((item) => (
            <Chip key={item.slug} label={item.name} selected={cuisine === item.slug} onPress={() => setCuisine(item.slug)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="Veg & non-veg" selected={!veg} onPress={() => setVeg('')} />
          <Chip label="Veg only" selected={veg === 'true'} onPress={() => setVeg('true')} />
          <Chip label="Non-veg" selected={veg === 'false'} onPress={() => setVeg('false')} />
          <Chip label="Any rating" selected={!minRating} onPress={() => setMinRating('')} />
          <Chip label="4+" selected={minRating === '4'} onPress={() => setMinRating('4')} />
          <Chip label="4.5+" selected={minRating === '4.5'} onPress={() => setMinRating('4.5')} />
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="Popularity" selected={sort === 'popularity'} onPress={() => setSort('popularity')} />
          <Chip label="Rating" selected={sort === 'rating'} onPress={() => setSort('rating')} />
          <Chip label="Price" selected={sort === 'price'} onPress={() => setSort('price')} />
          <Chip label="Delivery time" selected={sort === 'delivery_time'} onPress={() => setSort('delivery_time')} />
          <Chip label="Offers only" selected={offers === 'true'} onPress={() => setOffers(offers === 'true' ? '' : 'true')} />
          <Chip label="Under ₹250" selected={maxPrice === '250'} onPress={() => setMaxPrice(maxPrice === '250' ? '' : '250')} />
          <Chip label="Under 30 min" selected={maxTime === '30'} onPress={() => setMaxTime(maxTime === '30' ? '' : '30')} />
        </ScrollView>

        {loading ? <Loading label="Loading restaurants…" /> : null}
        {error ? <Banner>Could not load restaurants. {error}</Banner> : null}

        {dishes.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Matching dishes</Text>
            {dishes.map((dish) => (
              <Link key={dish.id} href={`/restaurants/${dish.restaurant_id}`} asChild>
                <Pressable style={styles.dish}>
                  <Image source={{ uri: dish.images?.[0]?.url || '' }} style={styles.dishImage} contentFit="cover" />
                  <View>
                    <Text style={styles.dishName}>{dish.name}</Text>
                    <Text style={styles.muted}>{rupees(dish.discounted_price || dish.price)}</Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>
        ) : null}

        {restaurants?.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)}
        {restaurants && restaurants.length === 0 ? <Text style={styles.muted}>No restaurants match these filters.</Text> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  search: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.text,
  },
  chips: { gap: 8 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 20, fontWeight: '700', color: Colors.text },
  dish: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: Colors.white,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  dishImage: { width: 80, height: 64, backgroundColor: '#FED7AA' },
  dishName: { fontWeight: '600', color: Colors.text },
  muted: { color: Colors.muted },
});
