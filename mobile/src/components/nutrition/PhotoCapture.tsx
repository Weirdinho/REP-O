/** Camera for photographing a package or a meal. The photo goes to the server for analysis and is never saved on the phone or by REPWISE. */
import React, { useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { radius, useTheme } from '@/theme';
import { Button, Card, Icon, Loading, Text } from '@/components/ui';

/** The server accepts up to 1.5M base64 characters; the phone camera is far larger, so quality and scale step down until it fits. */
const ATTEMPTS = [{ quality: 0.5, scale: 0.5 }, { quality: 0.35, scale: 0.4 }, { quality: 0.25, scale: 0.3 }];
const MAX_CHARS = 1_400_000;

export const PhotoCapture: React.FC<{
  mode: 'package' | 'meal';
  busy: boolean;
  onPhoto: (base64: string) => void;
}> = ({ mode, busy, onPhoto }) => {
  const t = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shooting, setShooting] = useState(false);

  const shoot = async () => {
    if (!camera.current || shooting || busy) return;
    setShooting(true);
    setError(null);
    try {
      for (const a of ATTEMPTS) {
        const pic = await camera.current.takePictureAsync({ base64: true, quality: a.quality, scale: a.scale, exif: false, skipProcessing: false });
        if (pic?.base64 && pic.base64.length <= MAX_CHARS) { onPhoto(pic.base64); return; }
      }
      setError('The photo was too large to send. Move a little further back and try again.');
    } catch {
      setError('Could not take the photo. Check that no other app is using the camera, then try again.');
    } finally {
      setShooting(false);
    }
  };

  if (!permission) return <Card><View style={{ height: 120 }}><Loading label="Checking camera access…" /></View></Card>;
  if (!permission.granted) {
    const blocked = !permission.canAskAgain && permission.status === 'denied';
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name={blocked ? 'videocam-off-outline' : 'camera-outline'} size={24} color={t.accentText} />
          <Text v="heading" style={{ flex: 1 }}>{blocked ? 'Camera access is off' : 'Allow the camera'}</Text>
        </View>
        <Text v="small" tone="muted">The photo is sent securely for analysis and is not saved by REPWISE or kept on your phone.</Text>
        {blocked ? (
          <Button title="Open Settings" icon="settings-outline" onPress={() => { void Linking.openSettings(); }} />
        ) : (
          <Button title="Allow camera" icon="camera" onPress={() => { void requestPermission(); }} />
        )}
      </Card>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <View style={{ height: 340, borderCurve: 'continuous', borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000', borderWidth: 1, borderColor: t.border }} accessible accessibilityLabel={mode === 'package' ? 'Camera. Point at the package or its nutrition label.' : 'Camera. Point at your meal.'}>
        <CameraView ref={camera} style={{ flex: 1 }} facing="back" onCameraReady={() => setReady(true)} onMountError={() => setError('The camera could not start. Another app may be using it.')} />
        {busy ? <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Loading label={mode === 'package' ? 'Reading the package…' : 'Identifying the food…'} /></View> : null}
      </View>
      <Text v="small" tone="muted">
        {mode === 'package' ? 'Fill the frame with the nutrition label or the front of the pack. Good light, hold still.' : 'Keep the whole plate in the frame, in good light. Foods that are separate on the plate are recognised separately.'}
      </Text>
      {error ? <Text v="small" tone="danger" accessibilityRole="alert">{error}</Text> : null}
      <Button title="Take photo" icon="camera" onPress={() => void shoot()} loading={shooting || busy} disabled={!ready || shooting || busy} />
    </View>
  );
};
