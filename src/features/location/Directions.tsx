import { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import * as Linking from 'expo-linking';
import { Body, Button, Card, TextAction } from '../../components/ui';
import { useRemote } from '../api/useRemote';
import { object } from '../api/client';

function decodeAddress(value: unknown) {
  const settings = object(value);
  return typeof settings.business_address === 'string' ? settings.business_address.trim() : '';
}
export function Directions() {
  const address = useRemote('/site-settings/public', null, decodeAddress);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const mounted = useRef(true), inFlight = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const base = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(address.data ?? '');
  async function open(withLocation: boolean) {
    if (!address.data || inFlight.current) return;
    inFlight.current = true; setBusy(true); setMessage('');
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      let url = base;
      if (withLocation) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!mounted.current) return;
        if (!permission.granted) throw Error('Permiso de ubicación denegado. Puedes abrir la dirección sin compartir tu ubicación.');
        const position = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(Error('No se pudo obtener tu ubicación a tiempo. Puedes abrir solo la dirección.')), 15000); }),
        ]);
        url += '&origin=' + encodeURIComponent(position.coords.latitude + ',' + position.coords.longitude);
      }
      if (mounted.current) await Linking.openURL(url);
    } catch (error) { if (mounted.current) setMessage(error instanceof Error ? error.message : 'No se pudieron abrir las indicaciones.'); }
    finally { if (timeout) clearTimeout(timeout); inFlight.current = false; if (mounted.current) setBusy(false); }
  }
  return <Card>
    <Body>Cómo llegar a la estética</Body>
    {address.loading ? <Body>Consultando dirección…</Body> : address.error ? <><Body>{address.error}</Body><TextAction label="Reintentar dirección" onPress={address.refresh} /></> : address.data ? <>
      <Body>{address.data}</Body><Body muted>Tu ubicación se utiliza solo al pedir indicaciones y se comparte con Google Maps al abrir la ruta. No se guarda en la cuenta.</Body>
      <Button label="Cómo llegar desde mi ubicación" icon="map-pin" secondary loading={busy} onPress={() => void open(true)} />
      <Button label="Abrir dirección sin mi ubicación" secondary disabled={busy} onPress={() => void open(false)} />
    </> : <Body>La dirección todavía no está configurada en el servidor.</Body>}
    {!!message && <Body>{message}</Body>}
  </Card>;
}
