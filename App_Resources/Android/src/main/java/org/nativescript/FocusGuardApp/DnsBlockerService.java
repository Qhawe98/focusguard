package org.nativescript.FocusGuardApp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;

import android.content.pm.ServiceInfo;

public class DnsBlockerService extends VpnService {

    private static final String TAG = "FocusGuard_DNS";
    private static final String CHANNEL_ID = "DnsBlockerChannel";
    private static final int NOTIF_ID = 2;

    private ParcelFileDescriptor vpnInterface = null;
    private Thread packetThread = null;
    private volatile boolean isRunning = false;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (isRunning) {
            return START_STICKY;
        }
        setupForegroundNotification();
        startVpn();
        return START_STICKY;
    }

    private void setupForegroundNotification() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "DNS Blocker",
                    NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle("Parental Mode Active")
                .setContentText("Blocking adult and betting sites")
                .setSmallIcon(getResources().getIdentifier(
                        "ic_launcher", "mipmap", getPackageName()))
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build();

        // ✅ Required on API 29+ when foregroundServiceType is declared in manifest
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, notification,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_ID, notification);
        }
    }

    private void startVpn() {
        try {
            Builder builder = new Builder()
                    .setSession("FocusGuard DNS Blocker")
                    .addAddress("10.0.0.2", 24)
                    // ✅ Route ALL traffic through VPN so we catch DNS queries
                    .addRoute("0.0.0.0", 0)
                    // ✅ Use our virtual address as DNS server
                    .addDnsServer("10.0.0.2")
                    .setMtu(1500)
                    // ✅ Exclude our own app to prevent infinite loop
                    .addDisallowedApplication(getPackageName());

            vpnInterface = builder.establish();

            if (vpnInterface == null) {
                Log.e(TAG, "VPN interface is null — consent not granted?");
                stopSelf();
                return;
            }

            isRunning = true;
            Log.d(TAG, "VPN established ✅");

            packetThread = new Thread(this::runPacketLoop, "DnsPacketLoop");
            packetThread.start();

        } catch (Exception e) {
            Log.e(TAG, "Failed to start VPN: ", e);
            stopSelf();
        }
    }

    private void runPacketLoop() {
        FileInputStream in = new FileInputStream(vpnInterface.getFileDescriptor());
        FileOutputStream out = new FileOutputStream(vpnInterface.getFileDescriptor());
        ByteBuffer packet = ByteBuffer.allocate(32767);

        Log.d(TAG, "Packet loop started");

        while (isRunning) {
            try {
                packet.clear();
                byte[] buf = packet.array();
                int length = in.read(buf);

                if (length <= 0) {
                    Thread.sleep(10);
                    continue;
                }

                // ✅ Only intercept UDP port 53 (DNS) — let everything else pass through
                if (!isUdpDns(buf, length)) {
                    // Forward non-DNS packets directly back out
                    out.write(buf, 0, length);
                    continue;
                }

                int ipHeaderLen = (buf[0] & 0x0F) * 4;
                int dnsOffset = ipHeaderLen + 8;

                if (dnsOffset >= length) {
                    continue;
                }

                // Only process queries (QR bit = 0)
                if ((buf[dnsOffset + 2] & 0x80) != 0) {
                    continue;
                }

                byte[] dnsPayload = new byte[length - dnsOffset];
                System.arraycopy(buf, dnsOffset, dnsPayload, 0, dnsPayload.length);

                String domain = DnsProxy.extractDomain(dnsPayload, 0);
                Log.d(TAG, "DNS query for: " + domain);

                String[] blocklist = getBlocklist();
                byte[] dnsResponse;

                if (DnsProxy.isDomainBlocked(domain, blocklist)) {
                    Log.d(TAG, "BLOCKED: " + domain);
                    dnsResponse = DnsProxy.buildBlockedResponse(dnsPayload);
                } else {
                    dnsResponse = DnsProxy.forwardToUpstream(dnsPayload);
                }

                byte[] responsePacket = buildUdpPacket(buf, ipHeaderLen, dnsResponse);
                out.write(responsePacket);

            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                if (isRunning) {
                    Log.e(TAG, "Packet loop error: ", e);
                }
            }
        }

        Log.d(TAG, "Packet loop ended");
    }

    private boolean isUdpDns(byte[] buf, int length) {
        if (length < 28) {
            return false;
        }
        if ((buf[0] & 0xF0) != 0x40) {
            return false;
        }
        if (buf[9] != 17) {
            return false;
        }

        int ipHeaderLen = (buf[0] & 0x0F) * 4;
        if (length < ipHeaderLen + 8) {
            return false;
        }

        int destPort = ((buf[ipHeaderLen + 2] & 0xFF) << 8) | (buf[ipHeaderLen + 3] & 0xFF);
        return destPort == 53;
    }

    private byte[] buildUdpPacket(byte[] originalIp, int ipHeaderLen, byte[] dnsResponse) {
        int totalLen = ipHeaderLen + 8 + dnsResponse.length;
        byte[] response = new byte[totalLen];

        System.arraycopy(originalIp, 0, response, 0, ipHeaderLen);

        response[2] = (byte) ((totalLen >> 8) & 0xFF);
        response[3] = (byte) (totalLen & 0xFF);

        // Swap src/dst IP
        System.arraycopy(originalIp, 12, response, 16, 4);
        System.arraycopy(originalIp, 16, response, 12, 4);

        // Swap UDP ports
        response[ipHeaderLen] = originalIp[ipHeaderLen + 2];
        response[ipHeaderLen + 1] = originalIp[ipHeaderLen + 3];
        response[ipHeaderLen + 2] = originalIp[ipHeaderLen];
        response[ipHeaderLen + 3] = originalIp[ipHeaderLen + 1];

        // UDP length
        int udpLen = 8 + dnsResponse.length;
        response[ipHeaderLen + 4] = (byte) ((udpLen >> 8) & 0xFF);
        response[ipHeaderLen + 5] = (byte) (udpLen & 0xFF);

        // UDP checksum = 0 (valid for UDP)
        response[ipHeaderLen + 6] = 0;
        response[ipHeaderLen + 7] = 0;

        // DNS payload
        System.arraycopy(dnsResponse, 0, response, ipHeaderLen + 8, dnsResponse.length);

        // Recalculate IP checksum
        response[10] = 0;
        response[11] = 0;
        int checksum = ipChecksum(response, ipHeaderLen);
        response[10] = (byte) ((checksum >> 8) & 0xFF);
        response[11] = (byte) (checksum & 0xFF);

        return response;
    }

    private int ipChecksum(byte[] buf, int headerLen) {
        int sum = 0;
        for (int i = 0; i < headerLen; i += 2) {
            sum += ((buf[i] & 0xFF) << 8) | (buf[i + 1] & 0xFF);
        }
        while ((sum >> 16) != 0) {
            sum = (sum & 0xFFFF) + (sum >> 16);
        }
        return ~sum & 0xFFFF;
    }

    private String[] getBlocklist() {
        try {
            SharedPreferences prefs = getSharedPreferences(
                    getPackageName() + "_preferences", Context.MODE_PRIVATE
            );
            String raw = prefs.getString("activeBlockedDomains", "[]");
            JSONArray arr = new JSONArray(raw);
            String[] result = new String[arr.length()];
            for (int i = 0; i < arr.length(); i++) {
                result[i] = arr.getString(i);
            }
            return result;
        } catch (Exception e) {
            Log.e(TAG, "Failed to read blocklist: ", e);
            return new String[0];
        }
    }

    @Override
    public void onDestroy() {
        isRunning = false;

        if (packetThread != null) {
            packetThread.interrupt();
            packetThread = null;
        }

        try {
            if (vpnInterface != null) {
                vpnInterface.close();
                vpnInterface = null;
            }
        } catch (Exception e) {
            Log.e(TAG, "Error closing VPN: ", e);
        }

        stopForeground(true);
        Log.d(TAG, "DnsBlockerService destroyed");
        super.onDestroy();
    }
}
