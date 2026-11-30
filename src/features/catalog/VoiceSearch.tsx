import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Body, Button } from '../../components/ui';

export function VoiceSearch({ onResult }: { onResult: (text: string) => void }) {
  const [listening, setListening] = useState(false), [message, setMessage] = useState('');
  const starting = useRef(false), mounted = useRef(true), active = useRef(false), focused = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener('change', state => { if (state !== 'active' && active.current) ExpoSpeechRecognitionModule.abort(); });
    return () => { mounted.current = false; listener.remove(); if (active.current) ExpoSpeechRecognitionModule.abort(); active.current = false; };
  }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; starting.current = false; if (active.current) ExpoSpeechRecognitionModule.abort(); active.current = false; setListening(false); };
  }, []));
  useSpeechRecognitionEvent('start', () => { if (mounted.current && active.current) { setListening(true); setMessage('Escuchando… Di el nombre del servicio o producto.'); } });
  useSpeechRecognitionEvent('end', () => { active.current = false; starting.current = false; if (mounted.current) setListening(false); });
  useSpeechRecognitionEvent('result', event => {
    const transcript = event.results[0]?.transcript;
    if (mounted.current && active.current && transcript) { onResult(transcript); setMessage('Búsqueda: ' + transcript); }
  });
  useSpeechRecognitionEvent('error', event => {
    const wasActive = active.current;
    active.current = false; starting.current = false;
    if (mounted.current && wasActive) { setListening(false); setMessage(event.error === 'not-allowed' ? 'Permiso de micrófono denegado. Puedes escribir tu búsqueda.' : 'No se pudo reconocer la voz. Puedes escribir o volver a intentarlo.'); }
  });
  async function dictate() {
    if (active.current) { ExpoSpeechRecognitionModule.stop(); return; }
    if (starting.current) return;
    starting.current = true;
    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) throw Error('El reconocimiento de voz no está disponible en este dispositivo. Puedes escribir.');
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!mounted.current || !focused.current) return;
      if (!permission.granted) throw Error('Permiso de micrófono denegado. Puedes escribir tu búsqueda.');
      active.current = true;
      ExpoSpeechRecognitionModule.start({ lang: 'es-MX', interimResults: true, continuous: false, maxAlternatives: 1, recordingOptions: { persist: false } });
    } catch (error) { active.current = false; starting.current = false; if (mounted.current) { setListening(false); setMessage(error instanceof Error ? error.message : 'No se pudo iniciar la búsqueda por voz.'); } }
  }
  return <><Button label={listening ? 'Detener búsqueda por voz' : 'Buscar por voz'} icon={listening ? 'square' : 'mic'} secondary onPress={() => void dictate()} /><Body muted>El micrófono se activa al pulsarlo. El servicio de voz del dispositivo puede procesar audio en línea; la app no guarda grabaciones.</Body>{!!message && <Body>{message}</Body>}</>;
}
