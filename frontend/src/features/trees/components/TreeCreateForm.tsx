import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Controller, useController, useWatch } from 'react-hook-form';
import { Image } from 'expo-image';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { fonts, layout } from '@/config/constants';
import { useTreeCreateForm } from '@/features/trees/hooks/useTreeCreateForm';
import type { Catalogos } from '@/features/catalogs/types';
import type { ArbolCrear, FotoLocal } from '@/features/trees/types';
import { ESPACIO_FINAL, useEspaciado } from '@/hooks/use-espaciado';
import { useIsWide } from '@/hooks/use-is-wide';
import { ObservationPicker } from '@/features/trees/components/ObservationPicker';
import { BioticAgentsFields } from '@/features/inspections/components/BioticAgentsFields';
import { AISuggestionsCard } from '@/features/ia/components/AISuggestionsCard';
import { useMiPerfil } from '@/features/perfil/hooks/usePerfil';
import { gestiona } from '@/features/perfil/schemas';
import type { RegistroDesdeSavia } from '@/features/savia/registroDesdeSavia';
import { ZONA_OTRA, nombresDeZonas, useZonas } from '@/features/zonas/api';
import { zonaEnPunto } from '@/features/zonas/geo';
import {
  Field,
  Denso,
  Heading,
  InlineMessage,
  Plegable,
  PrimaryButton,
  Screen,
  Section,
  SelectField,
} from '@/shared/components/FormControls';
import { Icon } from '@/shared/components/Icon';
import { parseDecimal, sanitizeDecimal } from '@/shared/utils/forms';
import { DISTANCIA_INSTITUCION_MAX_KM, PRECISION_GPS_MAX_M, distanceKm } from '@/shared/utils/geo';
import { crearEstilos, useTema } from '@/theme';
import { AvisoFotos } from '@/shared/components/AvisoFotos';
import { TamizajeFields } from '@/features/riesgo/components/TamizajeFields';

interface Props {
  catalogs: Catalogos;
  submitting: boolean;
  submitError?: string;
  onCancel: () => void;
  onSubmit: (values: ArbolCrear, photos: FotoLocal[]) => Promise<void>;
  /** Lo que ya identificó Savia: foto general, sugerencias aplicadas y GPS al abrir. */
  desdeSavia?: RegistroDesdeSavia;
}

const etapas = ['Plántula', 'Juvenil', 'Adulto', 'Senescente'] as const;
const interferencias = [
  'Ninguna',
  'Levantamiento de pisos',
  'Afectación de muros',
  'Cables eléctricos',
  'Otra infraestructura',
] as const;

function PhotoSlot({
  title,
  caption,
  photo,
  disabled = false,
  onPick,
  onRemove,
}: {
  title: string;
  caption: string;
  photo?: FotoLocal;
  disabled?: boolean;
  onPick: () => void;
  onRemove?: () => void;
}) {
  const styles = useStyles();
  const { palette } = useTema();
  if (photo) {
    return (
      <View style={styles.slotFilled}>
        <Image source={{ uri: photo.uri }} style={styles.slotImage} contentFit="cover" />
        <View style={styles.slotFooter}>
          <View style={styles.slotFooterText}>
            <Text style={styles.slotTitle}>{title}</Text>
            <Text style={styles.slotCaption} numberOfLines={1}>{photo.name}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Cambiar ${title}`} onPress={onPick} style={styles.slotAction}>
            <Icon name="refresh" size={16} color={palette.forest} />
          </Pressable>
          {onRemove ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${title}`} onPress={onRemove} style={styles.slotAction}>
              <Icon name="close" size={16} color={palette.red} />
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPick}
      style={({ pressed }) => [styles.slotEmpty, disabled && styles.slotDisabled, pressed && styles.pressed]}
    >
      <View style={styles.slotIcon}><Icon name="addPhoto" size={20} color={palette.forest} /></View>
      <Text style={styles.slotTitle}>{title}</Text>
      <Text style={styles.slotCaption}>{caption}</Text>
    </Pressable>
  );
}

export function TreeCreateForm({ catalogs, submitting, submitError, onCancel, onSubmit, desdeSavia }: Props) {
  const styles = useStyles();
  const { palette } = useTema();
  const isWide = useIsWide();
  const espacio = useEspaciado();
  const perfil = useMiPerfil();
  const form = useTreeCreateForm(catalogs, onSubmit, { institucionId: perfil.data?.institucion_id ?? undefined, desdeSavia });
  // El prefijo solo se usa para nombrar el árbol ante la IA; el código completo lo
  // asigna la base de datos al guardar y se muestra en la pantalla de registro hecho.
  const institucionId = useWatch({ control: form.control, name: 'institucion_id' });
  const institucion = catalogs.instituciones.find((item) => item.id === institucionId);
  const prefijo = institucion?.prefijo;
  // Las zonas son las de la institución elegida; si la zona actual no está entre ellas, se toma la primera.
  const zonasInstitucion = useZonas(institucionId || undefined);
  const zonas = nombresDeZonas(zonasInstitucion.data);
  const { zonaActual, fijarZona } = form;
  const claveZonas = zonas.join('|');
  useEffect(() => {
    if (!zonas.includes(zonaActual)) fijarZona(zonas[0]);
    // claveZonas resume la lista: cambia solo si cambian las zonas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveZonas, zonaActual]);
  const editaZonas = Boolean(institucionId) && gestiona(perfil.data, institucionId);
  // Si la zona está dibujada en el plano del colegio, el GPS la elige solo (se puede cambiar).
  const gpsLat = form.gps.location?.lat;
  const gpsLng = form.gps.location?.lng;
  const zonaPorGps = useMemo(
    () => (gpsLat != null && gpsLng != null && zonasInstitucion.data
      ? zonaEnPunto(zonasInstitucion.data.zonas, gpsLat, gpsLng)?.nombre ?? null
      : null),
    [gpsLat, gpsLng, zonasInstitucion.data],
  );
  useEffect(() => {
    if (zonaPorGps) fijarZona(zonaPorGps);
    // Solo cuando el GPS cae en otra zona: si la persona la cambia a mano, se respeta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zonaPorGps]);
  // Avisos (no bloquean): precisión baja del GPS o punto lejos de la institución elegida.
  const ubicacion = form.gps.location;
  const precisionBaja = ubicacion?.accuracy != null && ubicacion.accuracy > PRECISION_GPS_MAX_M;
  const distancia = ubicacion && institucion ? distanceKm(ubicacion, institucion) : null;
  const alturaM = useWatch({ control: form.control, name: 'altura_m' });
  const dapCm = useWatch({ control: form.control, name: 'dap_cm' });
  const fotoGeneral = form.photos.find((photo) => photo.tipo === 'completo');
  const fotoDetalle = form.photos.find((photo) => photo.tipo === 'detalle');
  const adicionales = form.photos.filter((photo) => photo.tipo === 'adicional');

  const { width: anchoVentana } = useWindowDimensions();
  // Desde este ancho caben tres columnas legibles al lado del riel de módulos.
  const enColumnas = anchoVentana >= ANCHO_TRES_COLUMNAS;

  const contenido = (
    <Denso activo={enColumnas}>
        <View style={enColumnas ? styles.encabezadoEnLinea : undefined}>
          <View style={styles.backAction}>
            <PrimaryButton title="Inventario" icon="back" variant="ghost" compact onPress={onCancel} />
          </View>
          <Heading
            enLinea={enColumnas}
            subtitle="Registra el árbol con ubicación, medidas, observaciones y evidencia fotográfica. Al guardar queda como su primera inspección, que revisará un docente."
          >
            Registrar árbol
          </Heading>
        </View>

        {desdeSavia ? (
          <InlineMessage tone="info">
            Savia ya identificó el árbol: puso la foto general y llenó la especie, la etapa y lo que vio en la foto. Revisa esos datos,
            confirma la ubicación y mide el tronco, la altura y la copa, que no se pueden sacar de una foto.
          </InlineMessage>
        ) : null}

        {/* En escritorio los cinco pasos se reparten en tres columnas para que el
            formulario entre en la ventana. Cada columna se desplaza por dentro si su
            contenido crece; la página no. En pantallas angostas siguen uno debajo de
            otro, que es como se llena desde el teléfono. */}
        <View style={[styles.pasos, enColumnas && styles.pasosEnColumnas]}>
          <Columna activa={enColumnas}>
          <Section compacto={enColumnas} step={1} icon="location" title="Identificación y ubicación" description="Institución, zona del campus y coordenadas GPS.">
            <View style={styles.row}>
              <View style={styles.cell}>
                <Controller
                  name="institucion_id"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <SelectField
                      label="Institución"
                      value={field.value}
                      options={catalogs.instituciones.map((item) => ({
                        label: item.nombre,
                        value: item.id,
                      }))}
                      onChange={field.onChange}
                      error={fieldState.error?.message}
                    />
                  )}
                />
              </View>
              <View style={styles.cell}>
                <Controller
                  name="zona"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <SelectField
                      label="Zona"
                      value={field.value}
                      options={zonas.map((value) => ({ label: value, value }))}
                      onChange={field.onChange}
                      error={fieldState.error?.message}
                      accion={editaZonas ? (
                        <Text
                          accessibilityRole="link"
                          style={styles.zonasLink}
                          numberOfLines={1}
                          onPress={() => router.push('/(app)/zones' as Href)}
                        >
                          Editar zonas
                        </Text>
                      ) : undefined}
                    />
                  )}
                />
                {zonaPorGps && form.zonaActual === zonaPorGps ? (
                  <Text style={styles.zonaGps}>El GPS cae en «{zonaPorGps}» según el plano del colegio. Puedes cambiarla.</Text>
                ) : null}
              </View>
            </View>
            {form.zonaActual === ZONA_OTRA ? (
              <Controller
                name="zona_otra"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    label="Especifica la zona"
                    maxLength={120}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={fieldState.error?.message}
                  />
                )}
              />
            ) : null}
            {form.gps.location ? (
              <View style={styles.gpsCaptured}>
                <View style={styles.gpsIcon}><Icon name="myLocation" size={20} color={palette.forest} /></View>
                <View style={styles.gpsText}>
                  <Text style={styles.gpsTitle}>Ubicación capturada</Text>
                  <Text style={styles.gpsCoords}>
                    {form.gps.location.lat.toFixed(6)}, {form.gps.location.lng.toFixed(6)}
                    {form.gps.location.accuracy == null
                      ? ''
                      : ` · precisión ${Math.round(form.gps.location.accuracy)} m`}
                  </Text>
                </View>
                <PrimaryButton
                  title="Actualizar"
                  icon="refresh"
                  variant="ghost"
                  compact
                  loading={form.gps.loading}
                  onPress={() => void form.updateLocation()}
                />
              </View>
            ) : (
              <PrimaryButton
                title={form.gps.loading ? 'Obteniendo ubicación…' : 'Capturar ubicación GPS'}
                icon="myLocation"
                compact={enColumnas}
                onPress={() => void form.updateLocation()}
                loading={form.gps.loading}
                variant="secondary"
              />
            )}
            {precisionBaja && ubicacion?.accuracy != null ? (
              <InlineMessage tone="warning">
                Precisión baja del GPS (±{Math.round(ubicacion.accuracy)} m). Si puedes, acércate a un lugar despejado y vuelve a capturar.
              </InlineMessage>
            ) : null}
            {distancia != null && distancia > DISTANCIA_INSTITUCION_MAX_KM && institucion ? (
              <InlineMessage tone="warning">
                La ubicación está a {distancia.toFixed(1)} km de {institucion.nombre_corto}. Verifica que la institución seleccionada sea la correcta.
              </InlineMessage>
            ) : null}
            {form.gps.error ? <InlineMessage>{form.gps.error}</InlineMessage> : null}
            {form.errors.gps_confirmado?.message ? (
              <InlineMessage>{form.errors.gps_confirmado.message}</InlineMessage>
            ) : null}
          </Section>

          <Section compacto={enColumnas} step={3} icon="ruler" title="Especie y medidas" description="Medidas tomadas en campo, en centímetros y metros. Máximos: tronco 500 cm (5 m), altura 25 m y copa 40 m.">
            <Controller
              name="especie_id"
              control={form.control}
              render={({ field, fieldState }) => (
                <SelectField
                  label="Especie"
                  value={field.value}
                  options={catalogs.especies.map((item) => ({
                    label: `${item.nombre_comun} (${item.nombre_cientifico})`,
                    value: item.id,
                  }))}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
            <View style={styles.row}>
              <View style={styles.cell}>
                <NumericField control={form.control} name="dap_cm" label="Diámetro del tronco (cm)" hint="Máximo 500 cm (5 m)" error={form.errors.dap_cm?.message} />
              </View>
              <View style={styles.cell}>
                <NumericField control={form.control} name="altura_m" label="Altura (m)" hint="Máximo 25 m" error={form.errors.altura_m?.message} />
              </View>
              <View style={styles.cell}>
                <NumericField control={form.control} name="copa_m" label="Diámetro de copa (m)" hint="Máximo 40 m" error={form.errors.copa_m?.message} />
              </View>
            </View>
            <Controller
              name="etapa"
              control={form.control}
              render={({ field, fieldState }) => (
                <SelectField
                  label="Etapa de desarrollo"
                  value={field.value}
                  options={etapas.map((value) => ({ label: value, value }))}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
          </Section>

          </Columna>
          <Columna activa={enColumnas}>
          <Section
            compacto={enColumnas}
            step={2}
            icon="camera"
            title="Fotografías"
            description="La foto general es obligatoria. Puedes agregar una de detalle y hasta tres adicionales."
          >
            <AvisoFotos />
            <View style={[styles.photoGrid, enColumnas && styles.photoGridDenso]}>
              <View style={enColumnas ? styles.celdaFoto : styles.cell}>
                <PhotoSlot
                  title="Vista general"
                  caption="Obligatoria"
                  photo={fotoGeneral}
                  onPick={() => void form.pickPhoto('completo')}
                  onRemove={fotoGeneral ? () => form.removePhoto(fotoGeneral) : undefined}
                />
              </View>
              <View style={enColumnas ? styles.celdaFoto : styles.cell}>
                <PhotoSlot
                  title="Detalle"
                  caption="Opcional"
                  photo={fotoDetalle}
                  onPick={() => void form.pickPhoto('detalle')}
                  onRemove={fotoDetalle ? () => form.removePhoto(fotoDetalle) : undefined}
                />
              </View>
              <View style={enColumnas ? styles.celdaFoto : styles.cell}>
                <PhotoSlot
                  title={`Adicionales (${adicionales.length}/3)`}
                  caption={adicionales.length >= 3 ? 'Límite alcanzado' : 'Opcional'}
                  disabled={adicionales.length >= 3}
                  onPick={() => void form.pickPhoto('adicional')}
                />
              </View>
            </View>
            {adicionales.length > 0 ? (
              <View style={styles.extraPhotos}>
                {adicionales.map((photo) => (
                  <View key={photo.uri} style={styles.extraPhoto}>
                    <Image source={{ uri: photo.uri }} style={styles.extraImage} contentFit="cover" />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Quitar foto adicional"
                      onPress={() => form.removePhoto(photo)}
                      style={styles.extraRemove}
                    >
                      <Icon name="close" size={14} color={palette.white} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            <AISuggestionsCard
              catalogs={catalogs}
              fotoGeneral={fotoGeneral}
              fotoDetalle={fotoDetalle}
              onApply={form.applySuggestion}
              onAnalizado={form.setIaAnalisisId}
              analisisInicial={desdeSavia?.analisis}
            />
          </Section>

          </Columna>
          <Columna activa={enColumnas}>
          <Section compacto={enColumnas} step={4} icon="leaf" title="Interferencias y observaciones" description="Infraestructura afectada, estado fitosanitario y agentes bióticos del árbol.">
            <Controller
              name="interferencia"
              control={form.control}
              render={({ field, fieldState }) => (
                <SelectField
                  label="Interferencia"
                  value={field.value}
                  options={interferencias.map((value) => ({ label: value, value }))}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
            {form.interferenciaActual === 'Otra infraestructura' ? (
              <Controller
                name="interferencia_otra"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    label="Describe la interferencia"
                    maxLength={120}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={fieldState.error?.message}
                  />
                )}
              />
            ) : null}
            <Plegable
              titulo="Observaciones fitosanitarias"
              resumen={form.observacionesActuales.length > 0
                ? `${form.observacionesActuales.length} marcada(s)`
                : 'Sin observaciones · se considera sano'}
              abierto={form.observacionesActuales.length > 0 || Boolean(form.errors.observaciones)}
            >
              <ObservationPicker
                observaciones={catalogs.observaciones}
                selected={form.observacionesActuales}
                error={form.errors.observaciones?.message}
                onToggle={form.toggleObservation}
                onClear={form.clearObservations}
              />
            </Plegable>
            <Plegable titulo="Agentes bióticos" resumen="Insectos, enfermedades, bejucos, epífitas">
              <BioticAgentsFields control={form.control} codigoArbol={prefijo ? `${prefijo}-XXXX` : undefined} />
            </Plegable>
            <Controller
              name="notas"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field
                  label="Notas de la inspección (opcional)"
                  maxLength={1000}
                  value={field.value ?? ''}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  multiline
                  placeholder="Lo que observaste y no está en la lista"
                  error={fieldState.error?.message}
                />
              )}
            />
          </Section>

          <Section
            compacto={enColumnas}
            step={5}
            icon="warning"
            title="Riesgo de caída"
            description="Lista visual de señales de falla y qué hay debajo. Orienta qué hacer y avisa a un docente si el riesgo es alto."
          >
            <Plegable
              titulo="Señales de falla"
              resumen="Opcional · orienta si hay riesgo alto"
              abierto={Boolean(form.tamizajeError)}
            >
              <TamizajeFields
                valor={form.tamizaje}
                onChange={form.cambiarTamizaje}
                alturaM={alturaM}
                dapCm={dapCm}
                error={form.tamizajeError}
              />
            </Plegable>
          </Section>

          </Columna>
        </View>

        {form.formError ? <InlineMessage>{form.formError}</InlineMessage> : null}
        {submitError ? <InlineMessage>{submitError}</InlineMessage> : null}
        <View style={[styles.actions, isWide && styles.actionsWide, enColumnas && styles.actionsCentradas]}>
          <View style={isWide ? styles.actionWide : undefined}>
            <PrimaryButton title="Cancelar" variant="secondary" onPress={onCancel} />
          </View>
          <View style={isWide ? styles.actionWide : undefined}>
            <PrimaryButton
              title="Guardar árbol"
              icon="check"
              loading={submitting}
              onPress={() => void form.submit()}
            />
          </View>
        </View>
    </Denso>
  );

  // En escritorio el marco no se desplaza: la altura la reparten las columnas.
  return (
    <Screen>
      {enColumnas ? (
        <View style={[styles.marcoFijo, { paddingHorizontal: espacio.pagina }]}>{contenido}</View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingHorizontal: espacio.pagina, gap: espacio.separacion + 4 }]}
          keyboardShouldPersistTaps="handled"
        >
          {contenido}
        </ScrollView>
      )}
    </Screen>
  );
}

/** Una columna del formulario en escritorio: se desplaza por dentro, no la página. */
function Columna({ activa, children }: PropsWithChildren<{ activa: boolean }>) {
  const styles = useStyles();
  if (!activa) return <>{children}</>;
  return (
    <ScrollView
      style={styles.columna}
      contentContainerStyle={styles.columnaContenido}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

function NumericField({
  control,
  name,
  label,
  error,
  hint,
}: {
  control: ReturnType<typeof useTreeCreateForm>['control'];
  name: 'dap_cm' | 'altura_m' | 'copa_m';
  label: string;
  error?: string;
  hint?: string;
}) {
  const { field } = useController({ name, control });
  // El texto escrito vive solo en el campo; al formulario llega el número ya validado (o nada si está vacío).
  const [text, setText] = useState(field.value == null ? '' : String(field.value));
  return (
    <Field
      label={label}
      value={text}
      onChangeText={(input) => {
        const clean = sanitizeDecimal(input);
        setText(clean);
        field.onChange(parseDecimal(clean));
      }}
      onBlur={field.onBlur}
      keyboardType="decimal-pad"
      inputMode="decimal"
      placeholder="0"
      hint={hint}
      error={error}
    />
  );
}

/** Desde este ancho entran tres columnas de formulario legibles al lado del riel
 *  de módulos. Por debajo, los pasos van uno tras otro como en el teléfono. */
const ANCHO_TRES_COLUMNAS = 1280;

const useStyles = crearEstilos(({ palette }) => ({
  content: { width: '100%', maxWidth: layout.formWidth, alignSelf: 'center', padding: 20, paddingTop: 16, paddingBottom: ESPACIO_FINAL, gap: 18 },
  // Escritorio: el marco ocupa la ventana y no se desplaza; lo hacen las columnas.
  marcoFijo: { flex: 1, minHeight: 0, width: '100%', maxWidth: layout.maxAppWidth, alignSelf: 'center', paddingTop: 8, paddingBottom: 8, gap: 8 },
  pasos: { gap: 18 },
  pasosEnColumnas: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 10 },
  columna: { flex: 1, minWidth: 0, minHeight: 0 },
  columnaContenido: { gap: 10, paddingBottom: 4 },
  backAction: { alignSelf: 'flex-start', marginLeft: -8 },
  // Volver, título y bajada en un solo renglón: gana alto para el formulario.
  encabezadoEnLinea: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  actionsCentradas: { justifyContent: 'center' },
  zonasLink: { color: palette.forest, fontSize: 11.5, fontFamily: fonts.bold },
  zonaGps: { marginTop: -6, marginBottom: 8, color: palette.muted, fontSize: 12, lineHeight: 17 },
  // Campos relacionados lado a lado cuando hay espacio; en teléfonos se apilan.
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  cell: { flexGrow: 1, flexBasis: 180 },
  gpsCaptured: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: palette.forestSoft },
  gpsIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: palette.paper },
  gpsText: { flex: 1, minWidth: 0 },
  gpsTitle: { color: palette.forest, fontSize: 14, fontFamily: fonts.bold },
  gpsCoords: { marginTop: 2, color: palette.muted, fontSize: 13 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  photoGridDenso: { gap: 8, flexWrap: 'nowrap' },
  // Las tres caben en un renglón: sin base mínima, se reparten el ancho.
  celdaFoto: { flex: 1, minWidth: 0, flexBasis: 0 },
  slotEmpty: { minHeight: 98, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 10, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: palette.placeholder, backgroundColor: palette.tile },
  slotDisabled: { opacity: 0.5 },
  slotIcon: { width: 32, height: 32, marginBottom: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: palette.forestSoft },
  slotFilled: { overflow: 'hidden', borderRadius: 14, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.paper },
  slotImage: { width: '100%', height: 96, backgroundColor: palette.line },
  slotFooter: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10 },
  slotFooterText: { flex: 1, minWidth: 0 },
  slotAction: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: palette.canvas },
  slotTitle: { color: palette.ink, fontSize: 12.5, fontFamily: fonts.bold, textAlign: 'center' },
  slotCaption: { color: palette.muted, fontSize: 11, textAlign: 'center' },
  extraPhotos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  extraPhoto: { width: 84, height: 84, overflow: 'hidden', borderRadius: 12 },
  extraImage: { width: '100%', height: '100%' },
  extraRemove: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(15, 42, 33, 0.7)' },
  divider: { height: 1, backgroundColor: palette.line },
  pressed: { opacity: 0.8 },
  actions: { gap: 10 },
  actionsWide: { flexDirection: 'row', justifyContent: 'flex-end' },
  actionWide: { minWidth: 180 },
}));
