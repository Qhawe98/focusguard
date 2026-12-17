package org.nativescript.FocusGuardApp;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;

public class DnsProxy {

    private static final String UPSTREAM_DNS = "8.8.8.8";
    private static final int DNS_PORT = 53;
    private static final int BUFFER_SIZE = 512;

    /**
     * Extracts the domain name from a raw DNS query packet.
     * DNS wire format: labels separated by length bytes, terminated by 0x00
     */
    public static String extractDomain(byte[] packet, int offset) {
        StringBuilder domain = new StringBuilder();
        int pos = offset + 12; // Skip DNS header (12 bytes)

        try {
            while (pos < packet.length) {
                int labelLen = packet[pos] & 0xFF;
                if (labelLen == 0) break;

                if (domain.length() > 0) domain.append(".");

                pos++;
                for (int i = 0; i < labelLen && pos < packet.length; i++, pos++) {
                    domain.append((char) (packet[pos] & 0xFF));
                }
            }
        } catch (Exception e) {
            return "";
        }

        return domain.toString().toLowerCase();
    }

    /**
     * Builds a DNS NXDOMAIN (blocked) response for the given query packet.
     * Copies the transaction ID and sets RCODE = 3 (Name Error).
     */
    public static byte[] buildBlockedResponse(byte[] query) {
        byte[] response = new byte[query.length];
        System.arraycopy(query, 0, response, 0, query.length);

        // Set QR bit (response) + RCODE 3 (NXDOMAIN)
        response[2] = (byte) 0x81; // QR=1, Opcode=0, AA=0, TC=0, RD=1
        response[3] = (byte) 0x83; // RA=1, Z=0, RCODE=3 (NXDOMAIN)

        // Zero out answer/authority/additional counts
        response[6] = 0; response[7] = 0;
        response[8] = 0; response[9] = 0;
        response[10] = 0; response[11] = 0;

        return response;
    }

    /**
     * Forwards a DNS query to upstream DNS and returns the real response.
     */
    public static byte[] forwardToUpstream(byte[] query) throws Exception {
        DatagramSocket socket = new DatagramSocket();
        socket.setSoTimeout(3000);

        try {
            InetAddress upstream = InetAddress.getByName(UPSTREAM_DNS);
            DatagramPacket request = new DatagramPacket(query, query.length, upstream, DNS_PORT);
            socket.send(request);

            byte[] responseBuffer = new byte[BUFFER_SIZE];
            DatagramPacket response = new DatagramPacket(responseBuffer, responseBuffer.length);
            socket.receive(response);

            byte[] result = new byte[response.getLength()];
            System.arraycopy(responseBuffer, 0, result, 0, response.getLength());
            return result;

        } finally {
            socket.close();
        }
    }

    /**
     * Checks if a domain matches the blocklist.
     * Supports subdomain matching — e.g. "www.pornhub.com" matches "pornhub.com"
     */
    public static boolean isDomainBlocked(String domain, String[] blocklist) {
        if (domain == null || domain.isEmpty()) return false;

        for (String blocked : blocklist) {
            if (blocked == null || blocked.isEmpty()) continue;
            String b = blocked.toLowerCase().trim();

            if (domain.equals(b) || domain.endsWith("." + b)) {
                return true;
            }
        }
        return false;
    }
}