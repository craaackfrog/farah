// ==UserScript==
// @name         Farah for claude.ai
// @namespace    farah-face
// @version      {{VERSION}}
// @description  An animated brush-drawn face beside the claude.ai composer that changes mood with each reply and dresses for the date, the hour and the weather. On other sites you pick, she looks away.
// @match        https://claude.ai/*
// @match        *://*/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        GM_openInTab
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
// Everywhere but claude.ai she only shows up on the sites typed into her settings. On any other page the script ends here.
// The list stays in Tampermonkey's storage: it is never in the settings that the Windows app gets.
const HOME = 'https://claude.ai/';
const readSites = () => GM_getValue('sites', []);
const SITE = location.hostname !== 'claude.ai';
if (SITE && !readSites().some((site) => location.hostname === site || location.hostname.endsWith('.' + site))) return;
