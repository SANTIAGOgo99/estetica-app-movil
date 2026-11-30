import type { PropsWithChildren } from 'react';
import { KeyboardAwareScrollView, KeyboardProvider } from 'react-native-keyboard-controller';
export const FormScrollView = KeyboardAwareScrollView;
export function KeyboardLayout({ children }: PropsWithChildren) { return <KeyboardProvider preload={false}>{children}</KeyboardProvider>; }
