import React from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafetyHazard } from '../services/mapApi';
import { colors, radii } from '../theme/tokens';

const CAMPUS_REGION = {
  latitude: 13.1331,
  longitude: 77.5685,
  latitudeDelta: 0.0025,
  longitudeDelta: 0.0025,
};

interface CampusMapProps {
  hazards: SafetyHazard[];
  getPinColor: (severity: SafetyHazard['severity']) => string;
}

export function CampusMap({ hazards, getPinColor }: CampusMapProps) {
  return (
    <View style={styles.mapContainer}>
      <MapView style={styles.map} initialRegion={CAMPUS_REGION}>
        {hazards.map((hazard) => (
          <Marker
            key={hazard.id}
            coordinate={{
              latitude: hazard.latitude,
              longitude: hazard.longitude,
            }}
            title={hazard.title}
            description={hazard.description}
            pinColor={getPinColor(hazard.severity)}
          />
        ))}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  mapContainer: {
    height: 280,
    borderRadius: radii.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  map: {
    flex: 1,
  },
});
