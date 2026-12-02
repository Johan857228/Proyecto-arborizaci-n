import { isAxiosError } from 'axios';
import { Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { layout } from '@/config/constants';
import { useAuthStore } from '@/features/auth/store';
import { esRutaDeModulo } from '@/features/modules/modulos';
import { ANCHO_RIEL, COLUMNA_RIEL, RielModulos } from '@/features/modules/components/RielModulos';
import { useMiPerfil } from '@/features/perfil/hooks/usePerfil';
import { useContactos } from '@/features/riesgo/api';
import { SaviaFab } from '@/features/savia/components/SaviaFab';
import { useIsWide } from '@/hooks/use-is-wide';
import { Denso } from '@/shared/components/FormControls';
import { AccesosRapidos } from '@/shared/components/AccesosRapidos';
import { AppBackground } from '@/shared/components/AppBackground';
import { AppHeader, BottomNav } from '@/shared/components/AppNavigation';
import { crearEstilos } from '@/theme';

/** Desde este ancho las pantallas usan la densidad compacta. */
const ANCHO_DENSO = 1280;

export default function AppLayout() {
  const styles = useStyles();
  const isWide = useIsWide();
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const mostrarAccesos = pathname === '/' || esRutaDeModulo(pathname);
  // En escritorio el riel lista todos los módulos del perfil, en columna desplazable.
  // Por debajo de ese ancho no cabe una columna, así que las mismas entradas pasan a
  // una barra compacta arriba del contenido.
  const lateral = width >= ANCHO_RIEL;
  // De este ancho para arriba hay sitio de sobra a lo ancho y poco a lo alto: las
  // pantallas se aprietan para caber sin desplazar. En teléfono y tableta no, que
  // ahí el dedo necesita campos altos.
  const denso = width >= ANCHO_DENSO;
  const perfil = useMiPerfil();
  const signOut = useAuthStore((state) => state.signOut);
  // Los contactos de emergencia de la sede quedan en la copia del teléfono: la ruta de emergencia
  // debe funcionar sin señal aunque nadie haya abierto Alertas.
  useContactos(perfil.data?.institucion_id ?? undefined);
  // El backend responde 403 al perfil de una cuenta desactivada: se cierra la sesión con el motivo.
  const cuentaDesactivada = isAxiosError(perfil.error) && perfil.error.response?.status === 403;

  useEffect(() => {
    if (cuentaDesactivada) {
      void signOut('Tu cuenta está desactivada. Habla con el administrador de tu institución.');
    }
  }, [cuentaDesactivada, signOut]);

  // El inicio y los módulos comparten los accesos rápidos. En teléfonos las secciones principales
  // siguen disponibles en la barra inferior y el fondo decorativo es común.
  return (
    <View style={styles.root}>
      <AppBackground />
      <AppHeader />
      <Denso activo={denso}>
      <View style={styles.content}>
        <View style={[styles.content, lateral && styles.conRiel]}>
          {lateral ? (
            <View style={styles.riel}>
              <RielModulos perfil={perfil.data} />
            </View>
          ) : mostrarAccesos ? (
            <AccesosRapidos perfil={perfil.data} pathname={pathname} lateral={false} />
          ) : null}
          <View style={styles.content}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: 'transparent' },
                animation: 'fade',
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="trees/index" />
              <Stack.Screen name="trees/new" />
            </Stack>
          </View>
        </View>
        {/* Savia, la IA de la app: siempre a mano en la esquina inferior derecha. */}
        <SaviaFab />
      </View>
      </Denso>
      {isWide ? null : <BottomNav />}
    </View>
  );
}

const useStyles = crearEstilos(({ palette }) => ({
  root: { flex: 1, backgroundColor: palette.sage },
  content: { flex: 1, minWidth: 0, minHeight: 0 },
  conRiel: { width: '100%', maxWidth: layout.maxAppWidth, alignSelf: 'center', flexDirection: 'row' },
  riel: { width: COLUMNA_RIEL + 16, flexShrink: 0, minHeight: 0, paddingLeft: 16, paddingVertical: 14 },
}));
