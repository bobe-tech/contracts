#!/usr/bin/env python3
"""
Simple HTTP server for testing the contract interface locally.
This server is needed because MetaMask may not work with file:// protocol.
"""

import http.server
import socketserver
import os
import webbrowser
from pathlib import Path

PORT = 8080
DIRECTORY = Path(__file__).parent

class MyHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)
    
    def end_headers(self):
        # Add CORS headers to allow MetaMask to work
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

if __name__ == "__main__":
    handler = MyHTTPRequestHandler
    
    print(f"Starting server at http://localhost:{PORT}")
    print(f"Serving files from: {DIRECTORY}")
    print("\nOpen http://localhost:8080/contract-interface.html in your browser")
    print("Press Ctrl+C to stop the server\n")
    
    with socketserver.TCPServer(("", PORT), handler) as httpd:
        # Open browser automatically
        webbrowser.open(f'http://localhost:{PORT}/contract-interface.html')
        
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")