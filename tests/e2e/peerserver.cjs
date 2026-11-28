const http = require('http');
const express = require('express');
const { ExpressPeerServer } = require('peer');
const app = express();
const server = http.createServer(app);
app.use('/myapp', ExpressPeerServer(server, { path: '/', allow_discovery: true }));
server.listen(9000, '127.0.0.1', () => console.log('peer server on 9000'));
