import type { PropsWithChildren } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';
export function FormScrollView({ bottomOffset, ...props }: ScrollViewProps & { bottomOffset?: number }) { void bottomOffset; return <ScrollView {...props} />; }
export function KeyboardLayout({ children }: PropsWithChildren) { return children; }
