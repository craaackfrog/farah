// ==UserScript==
// @name         Farah for claude.ai
// @namespace    farah-face
// @version      {{VERSION}}
// @description  An animated brush-drawn face beside the claude.ai composer that changes mood with each reply and dresses for the date, the hour and the weather.
// @match        https://claude.ai/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        window.focus
// @connect      api.open-meteo.com
// @connect      geocoding-api.open-meteo.com
// @connect      127.0.0.1
// @updateURL    https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js
// @downloadURL  https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js
// ==/UserScript==
(() => {
'use strict';

const VERSION = '{{VERSION}}';
