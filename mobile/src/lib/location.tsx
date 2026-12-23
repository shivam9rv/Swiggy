import { createContext, use, useMemo, useState, type PropsWithChildren } from 'react';

type LocationContextValue = {
  cityId: string | null;
  cityName: string;
  lat: string;
  lng: string;
  label: string;
  setCity: (id: string, name: string, lat: string, lng: string) => void;
  setCoords: (lat: string, lng: string, label: string) => void;
};

const LocationContext = createContext<LocationContextValue | null>(null);

export function LocationProvider({ children }: PropsWithChildren) {
  const [cityId, setCityId] = useState<string | null>(null);
  const [cityName, setCityName] = useState('Ahmedabad');
  const [lat, setLat] = useState('23.0225');
  const [lng, setLng] = useState('72.5714');
  const [label, setLabel] = useState('');

  const value = useMemo<LocationContextValue>(
    () => ({
      cityId,
      cityName,
      lat,
      lng,
      label,
      setCity: (id, name, nextLat, nextLng) => {
        setCityId(id);
        setCityName(name);
        setLat(nextLat);
        setLng(nextLng);
        setLabel(`Delivering around ${name}`);
      },
      setCoords: (nextLat, nextLng, nextLabel) => {
        setLat(nextLat);
        setLng(nextLng);
        setLabel(nextLabel);
      },
    }),
    [cityId, cityName, lat, lng, label],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocationStore() {
  const value = use(LocationContext);
  if (!value) throw new Error('useLocationStore must be used within LocationProvider');
  return value;
}
