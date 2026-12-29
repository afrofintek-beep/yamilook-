package com.yamilook.app;

import android.Manifest;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.nio.ByteBuffer;
import java.util.*;

@CapacitorPlugin(name = "KosololaKumosi", permissions = {
    @Permission(alias = "scan", strings = {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}),
    @Permission(alias = "host", strings = {Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT}),
    @Permission(alias = "auto", strings = {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_ADVERTISE}),
    @Permission(alias = "legacy", strings = {Manifest.permission.ACCESS_FINE_LOCATION})
})
public class KumosiPlugin extends Plugin {
    private static final UUID SERVICE = UUID.fromString("b07f4270-4df5-478a-9616-8ba38ac46e21");
    private static final UUID VALUE = UUID.fromString("b07f4271-4df5-478a-9616-8ba38ac46e21");
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, BluetoothDevice> peers = new HashMap<>();
    private BluetoothLeScanner scanner;
    private BluetoothLeAdvertiser advertiser;
    private ScanCallback scanCallback;
    private AdvertiseCallback advertiseCallback;
    private BluetoothGattServer server;
    private BluetoothGatt client;
    private int generation;
    private String pending;
    private boolean dual, scanReady, hostReady;
    private void ready() { if (dual ? scanReady && hostReady : scanReady || hostReady) event("state","state","ready"); }
    private byte[] payload;
    private void event(String kind, String key, String value) { JSObject data = new JSObject(); data.put("kind",kind); if(key != null) data.put(key,value); notifyListeners("nearby",data); }
    private void finish() {
        generation++; pending = null; dual=false; scanReady=false; hostReady=false; main.removeCallbacksAndMessages(null);
        try { if(scanner != null && scanCallback != null) scanner.stopScan(scanCallback); } catch(Exception ignored) {}
        try { if(advertiser != null && advertiseCallback != null) advertiser.stopAdvertising(advertiseCallback); } catch(Exception ignored) {}
        try { if(client != null) { client.disconnect(); client.close(); } } catch(Exception ignored) {}
        try { if(server != null) server.close(); } catch(Exception ignored) {}
        client=null; server=null; scanner=null; advertiser=null; payload=null; peers.clear();
    }
    private void fail() { finish(); event("error",null,null); }
    @Override protected void handleOnStop() { main.post(this::finish); }
    @Override protected void handleOnDestroy() { main.post(this::finish); }
    @PluginMethod public void stop(PluginCall call) { main.post(() -> { finish(); call.resolve(); }); }
    @PluginMethod public void start(PluginCall call) {
        main.post(() -> {
            finish();
            String mode = call.getString("mode");
            if(!"host".equals(mode) && !"scan".equals(mode) && !"auto".equals(mode)) { call.reject("Invalid mode"); return; }
            pending = call.getCallbackId();
            if(Build.VERSION.SDK_INT < 31 && "host".equals(mode)) { begin(call); return; }
            String alias = Build.VERSION.SDK_INT >= 31 ? mode : "legacy";
            if(getPermissionState(alias) != PermissionState.GRANTED) requestPermissionForAlias(alias,call,"permissionResult");
            else begin(call);
        });
    }
    @PermissionCallback private void permissionResult(PluginCall call) {
        main.post(() -> {
            if(!call.getCallbackId().equals(pending)) { call.reject("Cancelled"); return; }
            String alias=Build.VERSION.SDK_INT>=31 ? call.getString("mode") : "legacy";
            if(getPermissionState(alias) != PermissionState.GRANTED) { pending=null; call.reject("Permission denied"); return; }
            begin(call);
        });
    }
    private void begin(PluginCall call) {
        if(!call.getCallbackId().equals(pending)) { call.reject("Cancelled"); return; }
        pending=null; final int session = generation;
        try {
            BluetoothManager manager=(BluetoothManager)getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter=manager == null ? null : manager.getAdapter();
            if(adapter == null || !adapter.isEnabled()) throw new IllegalStateException();
            dual="auto".equals(call.getString("mode"));
            if(dual || "host".equals(call.getString("mode"))) {
                String raw=call.getString("token");
                if(raw==null || !raw.matches("[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}")) throw new IllegalArgumentException();
                UUID id=UUID.fromString(raw); payload=ByteBuffer.allocate(16).putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits()).array();
                advertiser=adapter.getBluetoothLeAdvertiser();
                if(advertiser==null) throw new IllegalStateException();
                advertiseCallback=new AdvertiseCallback(){
                    @Override public void onStartSuccess(AdvertiseSettings settings){main.post(() -> {if(session==generation){hostReady=true;ready();}});}
                    @Override public void onStartFailure(int error){main.post(() -> {if(session==generation)fail();});}
                };
                server=manager.openGattServer(getContext(),new BluetoothGattServerCallback(){
                    @Override public void onServiceAdded(int status,BluetoothGattService service){main.post(() -> {
                        if(session!=generation)return;
                        if(status!=BluetoothGatt.GATT_SUCCESS){fail();return;}
                        try {advertiser.startAdvertising(new AdvertiseSettings.Builder().setConnectable(true).setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).build(),new AdvertiseData.Builder().addServiceUuid(new ParcelUuid(SERVICE)).build(),advertiseCallback);}catch(Exception e){fail();}
                    });}
                    @Override public void onCharacteristicReadRequest(BluetoothDevice device,int requestId,int offset,BluetoothGattCharacteristic characteristic){main.post(() -> {
                        if(session!=generation || server==null)return;
                        try {boolean ok=VALUE.equals(characteristic.getUuid()) && payload!=null && offset>=0 && offset<=payload.length;
                            server.sendResponse(device,requestId,ok?BluetoothGatt.GATT_SUCCESS:BluetoothGatt.GATT_INVALID_OFFSET,offset,ok?Arrays.copyOfRange(payload,offset,payload.length):null);
                        }catch(Exception e){fail();}
                    });}
                });
                if(server==null)throw new IllegalStateException();
                BluetoothGattService service=new BluetoothGattService(SERVICE,BluetoothGattService.SERVICE_TYPE_PRIMARY);
                service.addCharacteristic(new BluetoothGattCharacteristic(VALUE,BluetoothGattCharacteristic.PROPERTY_READ,BluetoothGattCharacteristic.PERMISSION_READ));
                if(!server.addService(service))throw new IllegalStateException();
            }
            if(dual || "scan".equals(call.getString("mode"))) {
                scanner=adapter.getBluetoothLeScanner();if(scanner==null)throw new IllegalStateException();
                scanCallback=new ScanCallback(){
                    @Override public void onScanResult(int type,ScanResult result){main.post(() -> {
                        if(session!=generation || peers.size()>=20)return;
                        String id=result.getDevice().getAddress();
                        if(!peers.containsKey(id)){peers.put(id,result.getDevice());event("found","id",id);}
                    });}
                    @Override public void onScanFailed(int error){main.post(() -> {if(session==generation)fail();});}
                };
                scanner.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build()),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scanCallback);
                scanReady=true;ready();
            }
            main.postDelayed(() -> {if(session==generation){finish();event("state","state","stopped");}},120000);
            call.resolve();
        }catch(Exception e){finish();call.reject("Bluetooth unavailable");}
    }
    @PluginMethod public void connect(PluginCall call){main.post(() -> {
        BluetoothDevice device=peers.get(call.getString("id"));final int session=generation;
        if(device==null || client!=null){call.reject("Device unavailable");return;}
        try{
            scanner.stopScan(scanCallback);
            client=device.connectGatt(getContext(),false,new BluetoothGattCallback(){
                @Override public void onConnectionStateChange(BluetoothGatt gatt,int status,int state){main.post(() -> {
                    if(session!=generation || client!=gatt)return;
                    if(status!=BluetoothGatt.GATT_SUCCESS || state==BluetoothProfile.STATE_DISCONNECTED){fail();return;}
                    if(state==BluetoothProfile.STATE_CONNECTED && !gatt.discoverServices())fail();
                });}
                @Override public void onServicesDiscovered(BluetoothGatt gatt,int status){main.post(() -> {
                    if(session!=generation)return;
                    BluetoothGattService service=gatt.getService(SERVICE);BluetoothGattCharacteristic value=service==null?null:service.getCharacteristic(VALUE);
                    if(status!=BluetoothGatt.GATT_SUCCESS || value==null || !gatt.readCharacteristic(value))fail();
                });}
                @Override public void onCharacteristicRead(BluetoothGatt gatt,BluetoothGattCharacteristic value,int status){receive(value.getUuid(),value.getValue(),status,session);}
                @Override public void onCharacteristicRead(BluetoothGatt gatt,BluetoothGattCharacteristic value,byte[] bytes,int status){receive(value.getUuid(),bytes,status,session);}
            },BluetoothDevice.TRANSPORT_LE);
            if(client==null)throw new IllegalStateException();
            main.postDelayed(() -> {if(session==generation && client!=null)fail();},15000);
            call.resolve();
        }catch(Exception e){finish();call.reject("Connection failed");}
    });}
    private void receive(UUID id,byte[] bytes,int status,int session){final byte[] copy=bytes==null?null:bytes.clone();main.post(() -> {
        if(session!=generation)return;
        if(status!=BluetoothGatt.GATT_SUCCESS || !VALUE.equals(id) || copy==null || copy.length!=16){fail();return;}
        ByteBuffer b=ByteBuffer.wrap(copy);String token=new UUID(b.getLong(),b.getLong()).toString();if(dual){ BluetoothGatt completed=client; client=null; if(completed!=null){completed.disconnect();completed.close();} peers.clear(); } else finish();event("token","token",token);
    });}
}
