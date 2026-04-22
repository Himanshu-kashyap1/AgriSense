import React, { useState, useEffect, useRef } from 'react';
import { 
  View, Text, StyleSheet, SafeAreaView, StatusBar, 
  ActivityIndicator, ScrollView, TouchableOpacity, 
  FlatList, Alert, Platform, PermissionsAndroid 
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import RNBluetoothClassic from 'react-native-bluetooth-classic';

const Tab = createBottomTabNavigator();
const TARGET_DEVICE_NAME = "Agresense";

export default function App() {
  const [sensorData, setSensorData] = useState(null);
  const [device, setDevice] = useState(null);
  const [status, setStatus] = useState("INITIALIZING");
  
  const connecting = useRef(false);
  const lastDataTimestamp = useRef(Date.now());
  const monitorInterval = useRef(null);

  useEffect(() => {
    const init = async () => {
      await requestPermissions();
      autoConnect();
    };
    init();

    // WATCHDOG: Handles stagnant connections
    monitorInterval.current = setInterval(async () => {
      const now = Date.now();
      const secondsSinceLastData = (now - lastDataTimestamp.current) / 1000;
      
      if (device && secondsSinceLastData > 10) {
        console.log("Watchdog: Connection stagnant. Cleaning up...");
        const activeDevice = device;
        
        // Immediate State Reset
        setDevice(null);
        setSensorData(null);
        setStatus("RE-SYNCING");

        try {
          if (activeDevice) {
            // Safe disconnect: we don't await because the device might already be gone
            activeDevice.disconnect().catch(() => {}); 
          }
        } catch (e) {
          // Silent catch
        } finally {
          connecting.current = false;
          autoConnect();
        }
      }
    }, 5000);

    return () => {
      if (monitorInterval.current) clearInterval(monitorInterval.current);
    };
  }, [device]);

  const requestPermissions = async () => {
    if (Platform.OS === 'android' && Platform.Version >= 31) {
      await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      ]);
    }
  };

  const autoConnect = async () => {
    if (connecting.current || device) return;
    connecting.current = true;
    setStatus("SEARCHING");

    try {
      const paired = await RNBluetoothClassic.getBondedDevices();
      const target = paired.find(d => d.name === TARGET_DEVICE_NAME);

      if (target) {
        setStatus("LINKING");
        
        // HARDENED CONNECT: Prevents Promise ID errors
        const connected = await target.connect({
          CONNECTOR_TYPE: "rfcomm",
          DELIMITER: "\n",
          DEVICE_CHARSET: "utf-8",
        }).catch(err => {
          console.log("Connect promise caught safely:", err.message);
          return false; 
        });
        
        if (connected) {
          setDevice(target);
          setStatus("CONNECTED");
          lastDataTimestamp.current = Date.now();

          target.onDataReceived(event => {
            try {
              if (event.data) {
                const json = JSON.parse(event.data.trim());
                setSensorData(json);
                lastDataTimestamp.current = Date.now(); 
              }
            } catch (e) {}
          });
        }
      } else {
        setStatus("NOT PAIRED");
      }
    } catch (err) {
      setStatus("RETRYING");
      setDevice(null);
    } finally {
      connecting.current = false;
      if (!device) {
        setTimeout(() => {
          if (!device) autoConnect();
        }, 5000);
      }
    }
  };

  return (
    <NavigationContainer>
      <StatusBar barStyle="light-content" />
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: styles.tabBar,
          tabBarActiveTintColor: '#00FF41',
          tabBarInactiveTintColor: '#444',
          tabBarHideOnKeyboard: true,
        }}
      >
        <Tab.Screen 
          name="Data" 
          children={() => <DataScreen data={sensorData} status={status} device={device} />} 
        />
        <Tab.Screen name="Library" component={LibraryScreen} />
        <Tab.Screen 
          name="Crop" 
          children={() => <CropScreen data={sensorData} />} 
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

// --- DASHBOARD ---
const DataScreen = ({ data, status, device }) => (
  <SafeAreaView style={styles.container}>
    <View style={styles.header}>
      <View style={styles.asIcon}><Text style={styles.asText}>AS</Text></View>
      <Text style={styles.brandTitle}>AgriSense</Text>
      <View style={[styles.statusBadge, {backgroundColor: device ? '#003300' : '#330000'}]}>
        <Text style={[styles.statusLabel, {color: device ? '#00FF41' : '#FFBB00'}]}>
          ● {status}
        </Text>
      </View>
    </View>

    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.dataCard}>
        <Text style={styles.cardLabel}>Temperature</Text>
        <Text style={styles.cardValue}>{data?.temperature ?? '0'}°C</Text>
      </View>
      <View style={styles.dataCard}>
        <Text style={styles.cardLabel}>Humidity</Text>
        <Text style={styles.cardValue}>{data?.humidity ?? '0'}%</Text>
      </View>
      <View style={[styles.dataCard, {borderColor: '#1D2B2B'}]}>
        <Text style={[styles.cardLabel, {color: '#88C0D0'}]}>Soil Moisture</Text>
        <Text style={[styles.cardValue, {color: '#88C0D0'}]}>{data?.soil_percent ?? '0'}%</Text>
      </View>
    </ScrollView>
  </SafeAreaView>
);

// --- LIBRARY ---
const crops = [
  { id: '1', name: 'Tomato', sci: 'Solanum lycopersicum', info: `• MOISTURE: 60% - 80% (Critical)
• TEMP: 21°C - 29°C
• LIGHT: High Intensity

Tomatoes are highly sensitive to soil moisture consistency. To prevent Blossom End Rot, soil must remain moist but not waterlogged. Your AgriSense system should monitor for sudden drops in humidity, which can lead to leaf curl.

AI FOCUS: Early Blight, Late Blight, and Leaf Mold.` },
  { id: '2', name: 'Wheat', sci: 'Triticum aestivum', info: `• MOISTURE: 45% - 55%
• TEMP: 15°C - 24°C
• LIGHT: Moderate to High

Wheat requires specific moisture levels during the "tillering" and "booting" stages. It prefers slightly drier conditions during maturity to prevent fungal ear diseases. Highly susceptible to Rust if humidity remains above 70% in cool weather.

AI FOCUS: Yellow Rust, Leaf Rust, and Powdery Mildew.` },
  { id: '3', name: 'Rice', sci: 'Oryza sativa', info: `• MOISTURE: >85% (Submerged)
• TEMP: 25°C - 35°C
• LIGHT: High Intensity

Rice is a semi-aquatic plant requiring the water seal to be maintained. Lack of water during the panicle initiation stage will lead to massive yield loss. Moisture sensors are critical here to detect any water seepage in the paddy.

AI FOCUS: Bacterial Leaf Blight, Blast, and Brown Spot.` },
  { id: '4', name: 'Potato', sci: 'Solanum tuberosum', info: `• MOISTURE: 70% - 75%
• TEMP: 15°C - 20°C
• LIGHT: Full Sun

Potatoes require well-aerated soil with steady moisture for uniform tuber development. Fluctuating moisture results in "hollow heart." Since tubers grow underground, soil analog readings are vital to ensure the root zone stays damp.

AI FOCUS: Late Blight and Colorado Potato Beetle.` },
];

const LibraryScreen = () => (
  <SafeAreaView style={styles.container}>
    <Text style={styles.pageTitle}>Plant Library</Text>
    <FlatList
      data={crops}
      keyExtractor={item => item.id}
      renderItem={({item}) => (
        <TouchableOpacity style={styles.cropCard} onPress={() => Alert.alert(item.name, item.info)}>
          <View>
            <Text style={styles.cropName}>{item.name}</Text>
            <Text style={styles.cropSci}>{item.sci}</Text>
          </View>
          <Text style={styles.arrow}>→</Text>
        </TouchableOpacity>
      )}
    />
  </SafeAreaView>
);

// --- AI INTELLIGENCE ---
const CropScreen = ({ data }) => (
  <SafeAreaView style={styles.container}>
    <Text style={styles.pageTitle}>AI Intelligence</Text>
    <View style={styles.aiCard}>
      <View style={styles.scanHeader}>
        <Text style={styles.dots}>•••</Text>
        <Text style={styles.scanLabel}>LIVE SENSOR SCAN</Text>
      </View>
      
      <View style={styles.aiRow}>
        <Text style={styles.aiKey}>Irrigation Status</Text>
        <Text style={[styles.aiVal, {color: data?.irrigation === 'REQUIRED' ? '#FF3131' : '#00FF41'}]}>
          {data?.irrigation ?? 'IDLE'}
        </Text>
      </View>
      
      <View style={styles.aiRow}>
        <Text style={styles.aiKey}>Vision Status</Text>
        <Text style={[styles.aiVal, {color: data?.vision_status === 'NO_PLANT' ? '#FF3131' : '#00FF41'}]}>
          {data?.vision_status?.replace('_', ' ') ?? 'WAITING'}
        </Text>
      </View>

      {/* <View style={styles.aiRow}>
        <Text style={styles.aiKey}>System Relay</Text>
        <Text style={[styles.aiVal, {color: data?.pump_status === 'ON' ? '#FF3131' : '#FFF'}]}>
          PUMP {data?.pump_status ?? 'OFF'}
        </Text>
      </View> */}
    </View>
  </SafeAreaView>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000', paddingHorizontal: 20 },
  tabBar: { backgroundColor: '#050505', borderTopWidth: 0, height: 75, paddingBottom: 12 },
  header: { alignItems: 'center', marginTop: 40, marginBottom: 20 },
  asIcon: { width: 55, height: 55, backgroundColor: '#003300', transform: [{ rotate: '45deg' }], justifyContent: 'center', alignItems: 'center', borderRadius: 14 },
  asText: { color: '#00FF41', fontSize: 24, fontWeight: '900', transform: [{ rotate: '-45deg' }] },
  brandTitle: { fontSize: 32, fontWeight: '900', color: '#FFF', marginTop: 25, letterSpacing: 1 },
  statusBadge: { paddingHorizontal: 15, paddingVertical: 5, borderRadius: 20, marginTop: 15 },
  statusLabel: { fontSize: 10, fontWeight: 'bold', letterSpacing: 1 },
  scroll: { paddingBottom: 40 },
  dataCard: { backgroundColor: '#0A0A0A', padding: 25, borderRadius: 22, marginBottom: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#1A1A1A' },
  cardLabel: { fontSize: 16, color: '#FFF', fontWeight: 'bold' },
  cardValue: { fontSize: 30, color: '#FFF', fontWeight: '900' },
  pageTitle: { fontSize: 32, fontWeight: 'bold', color: '#FFF', marginVertical: 35 },
  cropCard: { backgroundColor: '#0A0A0A', padding: 25, borderRadius: 22, marginBottom: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#111' },
  cropName: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  cropSci: { color: '#444', fontSize: 12, fontStyle: 'italic', marginTop: 5 },
  arrow: { color: '#00FF41', fontSize: 20 },
  aiCard: { backgroundColor: '#0A0A0A', padding: 30, borderRadius: 28, borderWidth: 1.5, borderColor: '#003300', borderStyle: 'dashed' },
  scanHeader: { alignItems: 'center', marginBottom: 35 },
  dots: { color: '#FFF', fontSize: 22, letterSpacing: 3 },
  scanLabel: { color: '#00FF41', fontSize: 10, fontWeight: 'bold', marginTop: 8, letterSpacing: 1 },
  aiRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 20, borderBottomWidth: 0.5, borderBottomColor: '#222' },
  aiKey: { color: '#888', fontSize: 14, fontWeight: '500' },
  aiVal: { fontSize: 14, fontWeight: 'bold', color: '#FFF' }
});