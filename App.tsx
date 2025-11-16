
import React, { useState, useEffect, useRef, useCallback, useContext, createContext } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import type { Settings, AnalysisResult, Bump, CsvRow, SavedRoute, RecordedRow, RecordingMetadata, SavedRecording, AnalyticsData, DeploymentEvent } from './types';
import { parseCsv, analyzeData, toGeoJSON, toKML } from './services/analysisService';
import { getRoutes, deleteRoute, saveRoute, getRecordingsList, getRecordingData, uploadRecording, recordedDataToCsvString } from './services/cloudService';
import * as webAnalyticsService from './services/webAnalyticsService';


// --- Type definitions for Leaflet & Chart.js ---
declare const L: any;
declare const Chart: any;

// ====================================================================================
// --- THEME MANAGEMENT ---
// ====================================================================================

type Theme = 'light' | 'dark';
interface ThemeContextType {
    theme: Theme;
    toggleTheme: () => void;
}
const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [theme, setTheme] = useState<Theme>(() => {
        const storedTheme = localStorage.getItem('theme');
        return (storedTheme === 'light' || storedTheme === 'dark') ? storedTheme : 'dark';
    });

    useEffect(() => {
        const root = window.document.documentElement;
        if (theme === 'light') {
            root.classList.remove('dark');
        } else {
            root.classList.add('dark');
        }
        localStorage.setItem('theme', theme);
    }, [theme]);

    const toggleTheme = () => {
        setTheme(prevTheme => (prevTheme === 'light' ? 'dark' : 'light'));
    };
    
    return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
};

const useTheme = () => {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
};

// --- ICONS (SVG Strings) ---
const SunIcon: React.FC<{className?: string}> = ({className}) => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M12 2.25a.75.75 0 01.75.75v2.25a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75zM7.5 12a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM18.894 6.106a.75.75 0 010 1.06l-1.591 1.59a.75.75 0 11-1.06-1.06l1.59-1.59a.75.75 0 011.06 0zM21.75 12a.75.75 0 01-.75.75h-2.25a.75.75 0 010-1.5h2.25a.75.75 0 01.75.75zM17.894 17.894a.75.75 0 01-1.06 0l-1.59-1.591a.75.75 0 111.06-1.06l1.59 1.59a.75.75 0 010 1.06zM12 18a.75.75 0 01.75.75v2.25a.75.75 0 01-1.5 0v-2.25A.75.75 0 0112 18zM6.106 17.894a.75.75 0 010-1.06l1.59-1.59a.75.75 0 111.06 1.06l-1.59 1.59a.75.75 0 01-1.06 0zM4.5 12a.75.75 0 01-.75.75H1.5a.75.75 0 010-1.5h2.25a.75.75 0 01.75.75zM6.106 6.106a.75.75 0 011.06 0l1.591 1.59a.75.75 0 01-1.06 1.06l-1.59-1.59a.75.75 0 010-1.06z" /></svg>;
const MoonIcon: React.FC<{className?: string}> = ({className}) => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className}><path fillRule="evenodd" d="M9.528 1.718a.75.75 0 01.162.819A8.97 8.97 0 009 6a9 9 0 009 9 8.97 8.97 0 004.472-.69a.75.75 0 01.82.162button 15.93 15.93 0 01-1.592 2.388c-2.352 2.352-5.46 3.638-8.84 3.638-3.379 0-6.488-1.286-8.84-3.638-2.352-2.352-3.638-5.46-3.638-8.84 0-3.379 1.286-6.488 3.638-8.84a15.93 15.93 0 012.388-1.592zM12 18a.75.75 0 00.75-.75V11.25a.75.75 0 00-1.5 0v6c0 .414.336.75.75.75z" clipRule="evenodd" /></svg>;
const StartIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8"><path fillRule="evenodd" d="M4.5 5.653c0-1.426 1.529-2.33 2.779-1.643l11.54 6.647c1.295.742 1.295 2.545 0 3.286L7.279 20.99c-1.25.717-2.779-.217-2.779-1.643V5.653z" clipRule="evenodd" /></svg>;
const StopIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8"><path fillRule="evenodd" d="M4.5 7.5a3 3 0 013-3h9a3 3 0 013 3v9a3 3 0 01-3 3h-9a3 3 0 01-3-3v-9z" clipRule="evenodd" /></svg>;
const ArrowUpIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-8 h-8"><path fillRule="evenodd" d="M10 18a.75.75 0 01-.75-.75V4.06L5.72 7.59a.75.75 0 01-1.06-1.06l4.25-4.25a.75.75 0 011.06 0l4.25 4.25a.75.75 0 11-1.06 1.06L10.75 4.06V17.25A.75.75 0 0110 18z" clipRule="evenodd" /></svg>;
const ArrowDownIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-8 h-8"><path fillRule="evenodd" d="M10 2a.75.75 0 01.75.75v13.19l3.53-3.53a.75.75 0 111.06 1.06l-4.25 4.25a.75.75 0 01-1.06 0L5.72 11.03a.75.75 0 111.06-1.06l3.22 3.22V2.75A.75.75 0 0110 2z" clipRule="evenodd" /></svg>;
const ArrowLeftIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-8 h-8"><path fillRule="evenodd" d="M18 10a.75.75 0 01-.75.75H4.06l3.53 3.53a.75.75 0 11-1.06 1.06l-4.25-4.25a.75.75 0 010-1.06l4.25-4.25a.75.75 0 111.06 1.06L4.06 9.25H17.25A.75.75 0 0118 10z" clipRule="evenodd" /></svg>;
const ArrowRightIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-8 h-8"><path fillRule="evenodd" d="M2 10a.75.75 0 01.75-.75h13.19l-3.53-3.53a.75.75 0 011.06-1.06l4.25 4.25a.75.75 0 010-1.06l-4.25 4.25a.75.75 0 11-1.06-1.06L15.94 10.75H2.75A.75.75 0 012 10z" clipRule="evenodd" /></svg>;
const CloseIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6"><path fillRule="evenodd" d="M5.47 5.47a.75.75 0 011.06 0L12 10.94l5.47-5.47a.75.75 0 111.06 1.06L13.06 12l5.47 5.47a.75.75 0 11-1.06 1.06L12 13.06l-5.47 5.47a.75.75 0 01-1.06-1.06L10.94 12 5.47 6.53a.75.75 0 010-1.06z" clipRule="evenodd" /></svg>
const UploadIcon = () => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v12" /></svg>;
const RecordIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-10 h-10"><path fillRule="evenodd" d="M7.5 6v.75H5.513c-.96 0-1.762.724-1.865 1.679l-1.263 12A1.875 1.875 0 002.25 22.5h15.5a1.875 1.875 0 001.865-2.071l-1.263-12a1.875 1.875 0 00-1.865-1.679H16.5V6a4.5 4.5 0 10-9 0zM12 3a3 3 0 00-3 3v.75h6V6a3 3 0 00-3-3zm-3 8.25a.75.75 0 01.75-.75h3a.75.75 0 010 1.5h-3a.75.75 0 01-.75-.75z" clipRule="evenodd" /></svg>;
const AdminIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-10 h-10"><path d="M11.47 3.84a.75.75 0 011.06 0l8.69 8.69a.75.75 0 101.06-1.06l-8.689-8.69a2.25 2.25 0 00-3.182 0l-8.69 8.69a.75.75 0 001.061 1.06l8.69-8.69z" /><path d="M12 5.432l8.159 8.159c.026.026.05.054.07.084v6.101A2.25 2.25 0 0117.75 22h-3.25a.75.75 0 01-.75-.75V16.5a.75.75 0 00-.75-.75h-2.5a.75.75 0 00-.75.75v4.75a.75.75 0 01-.75.75h-3.25A2.25 2.25 0 013.25 19.75v-6.101c.02-.03.044-.058.07-.084L12 5.432z" /></svg>;
const UserIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-10 h-10"><path fillRule="evenodd" d="M8.25 6.75a3.75 3.75 0 117.5 0 3.75 3.75 0 01-7.5 0zM15.75 9.75a3 3 0 116 0 3 3 0 01-6 0zM2.25 9.75a3 3 0 116 0 3 3 0 01-6 0zM6.31 15.117A.75.75 0 017.05 14.5h9.9a.75.75 0 01.74 1.228 4.5 4.5 0 01-3.69 3.023.75.75 0 01-.82-.727V17.5a.75.75 0 00-.75-.75h-2.52a.75.75 0 00-.75.75v.552a.75.75 0 01-.82.727 4.5 4.5 0 01-3.69-3.023.75.75 0 01-.43-.616zM15.75 12a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM2.25 12a1.5 1.5 0 100 3 1.5 1.5 0 000-3z" clipRule="evenodd" /></svg>;
const ChartIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path d="M15.5 2.5a3 3 0 0 0-5.885.523 3 3 0 0 0-5.115-.223.75.75 0 0 1-1.293-.751 4.5 4.5 0 0 1 7.691.336 4.5 4.5 0 0 1 8.38-1.037.75.75 0 1 1-1.482.254A3 3 0 0 0 15.5 2.5z" /><path d="M5.5 6.5a3 3 0 0 0-2.885 4.023 3 3 0 0 0 4.115 2.223.75.75 0 1 1 .586-1.417 1.5 1.5 0 0 1-2.057-1.112A1.5 1.5 0 0 1 6.5 8a.75.75 0 0 1 0 1.5 1.5 1.5 0 0 1-1.5-1.5.75.75 0 0 0-1.5 0 3 3 0 0 0 3 3 .75.75 0 0 0 0-1.5A1.5 1.5 0 0 1 5 9.5a.75.75 0 0 1 1.5 0 1.5 1.5 0 0 1-1.057 1.417.75.75 0 1 1-1.172.834 3 3 0 0 0 4.115-2.223.75.75 0 0 1 1.293.751 4.5 4.5 0 0 1-6.191-3.336A4.5 4.5 0 0 1 5.5 5c1.92 0 3.571 1.212 4.242 2.922a.75.75 0 1 1-1.39.557A3.001 3.001 0 0 0 5.5 6.5z" /><path d="M14.5 11.5a1.5 1.5 0 0 1 1.5-1.5.75.75 0 0 0 0-1.5 3 3 0 0 0-3 3 .75.75 0 0 0 1.5 0z" /></svg>;
const SimulateIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path fillRule="evenodd" d="M2 10a.75.75 0 0 1 .75-.75h12.55l-2.22-2.22a.75.75 0 1 1 1.06-1.06l3.5 3.5a.75.75 0 0 1 0 1.06l-3.5 3.5a.75.75 0 1 1-1.06-1.06l2.22-2.22H2.75A.75.75 0 0 1 2 10Z" clipRule="evenodd" /></svg>;
const SaveIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" /></svg>;
const TrashIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path fillRule="evenodd" d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.58.22-2.365.468a.75.75 0 1 0 .53 1.405c.745-.233 1.49-.387 2.235-.438v10.518c0 .356.12.696.33.972l1.1 1.467a.75.75 0 0 0 1.14 0l1.1-1.467a1.25 1.25 0 0 0 .33-.972V5.627c.745.05 1.49.205 2.235.438a.75.75 0 1 0 .53-1.405c-.785-.248-1.57-.39-2.365-.468V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4.25a1.25 1.25 0 0 0-1.25 1.25v10.5a.75.75 0 0 0 .75.75h1a.75.75 0 0 0 .75-.75V5.5A1.25 1.25 0 0 0 10 4.25Z" clipRule="evenodd" /></svg>;
const CloudUploadIcon = () => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" /></svg>;
const FolderIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path fillRule="evenodd" d="M2 4.75C2 3.784 2.784 3 3.75 3h4.94l1.84 1.84A.75.75 0 0 0 11.06 5H16.25c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 16.25 17H3.75A1.75 1.75 0 0 1 2 15.25V4.75ZM3.5 6.25v9a.25.25 0 0 0 .25.25h12.5a.25.25 0 0 0 .25-.25v-8.5a.25.25 0 0 0-.25-.25H11.06a2.25 2.25 0 0 1-1.59-.66L7.625 4.5H3.75a.25.25 0 0 0-.25.25Z" clipRule="evenodd" /></svg>;
const DashboardIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path fillRule="evenodd" d="M2.5 3A1.5 1.5 0 0 0 1 4.5v11A1.5 1.5 0 0 0 2.5 17h15a1.5 1.5 0 0 0 1.5-1.5v-11A1.5 1.5 0 0 0 17.5 3h-15Zm11.5 1a.5.5 0 0 1 .5.5v2.5a.5.5 0 0 1-1 0V5h-3a.5.5 0 0 1 0-1h3.5Z M7.5 4a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-1 0V5h-3a.5.5 0 0 1 0-1h3.5Z M4 9.5A.5.5 0 0 1 4.5 9h3a.5.5 0 0 1 0 1h-3a.5.5 0 0 1-.5-.5Zm4 .5a.5.5 0 0 0 0-1h3.5a.5.5 0 0 0 0 1H8Zm4.5-1a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-1 0v-5a.5.5 0 0 1 .5-.5Zm-5 3a.5.5 0 0 1 .5.5v2.5a.5.5 0 0 1-1 0V12a.5.5 0 0 1 .5-.5Z" clipRule="evenodd" /></svg>;
const AnalyticsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path d="M11.983 1.907a.75.75 0 00-1.966 0l-4.25 2.5a.75.75 0 00.983 1.298L10 3.937l3.25 1.768a.75.75 0 00.983-1.298l-4.25-2.5zM10 5.437l-4.25 2.29-4.25-2.5a.75.75 0 00-.983 1.298l4.25 2.5v4.215a.75.75 0 00.41.678l4.25 2.5a.75.75 0 00.68 0l4.25-2.5a.75.75 0 00.41-.678V8.764l4.25-2.5a.75.75 0 00-.983-1.298l-4.25 2.5L10 5.437zM2.5 11.063V9.75l3.25 1.768v1.313L2.5 11.063zm15 0l-3.25 1.768v1.313L17.5 9.75v1.313zM10 16.063l-3.25-1.768v-1.313L10 14.75l3.25-1.768v1.313L10 16.063z" /></svg>;
const RocketIcon = () => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.63 2.18a14.98 14.98 0 00-2.17 6.16m12.12 6.16a6 6 0 01-7.38 5.84m-5.84-7.38a14.98 14.98 0 00-6.16-12.12A14.98 14.98 0 0014.37 15.6a14.98 14.98 0 002.17-6.16m-12.12 6.16a6 6 0 017.38-5.84m5.84 7.38a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.63 2.18a14.98 14.98 0 00-2.17 6.16m12.12 6.16a6 6 0 01-7.38-5.84" /></svg>;
const SearchIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11ZM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9Z" clipRule="evenodd" /></svg>;
const InfoIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path fillRule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z" clipRule="evenodd" /></svg>;
const FullScreenIcon = () => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" /></svg>;
const ExitFullScreenIcon = () => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9V4.5M15 9h4.5M15 9l5.25-5.25M15 15v4.5M15 15h4.5M15 15l5.25 5.25" /></svg>;
const ZoomToFitIcon = () => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM13.5 10.5h-6" /></svg>;
const ChevronDownIcon: React.FC<{className?: string}> = ({ className }) => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={className}><path fillRule="evenodd" d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" /></svg>;
const OptionsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path d="M10 3a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM10 8.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM11.5 15.5a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0Z" /></svg>;
const SettingsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path fillRule="evenodd" d="M11.078 2.25c-.217-.065-.434-.1-.652-.1-.218 0-.435.035-.652.1-.866.26-1.58 1.059-1.58 2.025v.344a.75.75 0 0 0 .5.71l.603.226c.26.098.535.146.82.146s.56-.048.82-.146l.603-.226a.75.75 0 0 0 .5-.71v-.344c0-.966-.714-1.765-1.58-2.025ZM12.25 8.25a.75.75 0 0 0-.75-.75h-3.5a.75.75 0 0 0 0 1.5h3.5a.75.75 0 0 0 .75-.75Z" clipRule="evenodd" /><path d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM9.43 5.932a.75.75 0 0 0 1.14 0l.286-.42a.75.75 0 0 0-.57-.932H9.714a.75.75 0 0 0-.57.932l.286.42Zm2.29 1.624a.75.75 0 1 0-1.14 0l-.286.42a.75.75 0 1 0 .57.932h1.143a.75.75 0 1 0 .57-.932l-.286-.42Z" /></svg>;

// --- Type definitions for AI responses ---
type AiLocationResponseItem = {
    name: string;
    latitude: number;
    longitude: number;
};

const isAiLocationResponseItem = (item: unknown): item is AiLocationResponseItem => {
    if (typeof item !== 'object' || item === null) {
        return false;
    }
    const obj = item as Record<string, unknown>;
    return (
        typeof obj.name === 'string' &&
        typeof obj.latitude === 'number' &&
        typeof obj.longitude === 'number'
    );
};


// --- Helper Functions ---
const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371e3; // metres
    const φ1 = lat1 * Math.PI / 180; const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180; const Δλ = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // in metres
};

const calculateBearing = (startLat: number, startLng: number, destLat: number, destLng: number): number => {
    const toRadians = (deg: number) => deg * Math.PI / 180;
    const toDegrees = (rad: number) => rad * 180 / Math.PI;

    const startLatRad = toRadians(startLat);
    const destLatRad = toRadians(destLat);
    const deltaLngRad = toRadians(destLng - startLng);

    const y = Math.sin(deltaLngRad) * Math.cos(destLatRad);
    const x = Math.cos(startLatRad) * Math.sin(destLatRad) - Math.sin(startLatRad) * Math.cos(destLatRad) * Math.cos(deltaLngRad);
    
    const brngRad = Math.atan2(y, x);
    
    return (toDegrees(brngRad) + 360) % 360; // Normalize to 0-360
};

const getSeverityColor = (normalizedValue: number): string => {
    if (isNaN(normalizedValue)) return `rgb(255, 235, 59)`;
    const lowColor = { r: 255, g: 235, b: 59 }; // Yellow
    const highColor = { r: 244, g: 67, b: 54 }; // Red

    const r = Math.round(lowColor.r + normalizedValue * (highColor.r - lowColor.r));
    const g = Math.round(lowColor.g + normalizedValue * (highColor.g - lowColor.g));
    const b = Math.round(lowColor.b + normalizedValue * (highColor.b - lowColor.b));

    return `rgb(${r}, ${g}, ${b})`;
};

const ThemeToggle: React.FC = () => {
    const { theme, toggleTheme } = useTheme();
    return (
        <button
            onClick={toggleTheme}
            className="p-2 rounded-full text-gray-400 dark:text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
            aria-label="Toggle theme"
        >
            {theme === 'dark' ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />}
        </button>
    );
};

// ====================================================================================
// --- SHARED COMPONENTS ---
// ====================================================================================
const MapComponent: React.FC<{
    csvResult: { tripCoordinates: [number, number][]; bumps: Bump[] } | null;
    aiLocations: { lat: number, lng: number, name: string, type: string }[] | null;
    selectedBump: Bump | null;
    livePosition?: { lat: number, lng: number };
    onBumpClick?: (bump: Bump) => void;
    zoomToFitTrigger?: number;
}> = ({ csvResult, aiLocations, selectedBump, livePosition, onBumpClick, zoomToFitTrigger }) => {
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<any>(null);
    const { theme } = useTheme();
    const polylineRef = useRef<any>(null);
    const bumpMarkersRef = useRef<Map<number, any>>(new Map());
    const aiMarkersRef = useRef<any[]>([]);
    const selectedMarkerRef = useRef<any>(null);
    const livePositionMarkerRef = useRef<any>(null);

    const DEFAULT_BUMP_STYLE = { weight: 1, opacity: 1, fillOpacity: 0.7 };
    const SELECTED_BUMP_STYLE = { fillColor: "#ffeb3b", color: "#fff", weight: 2, opacity: 1, fillOpacity: 0.9 };

    useEffect(() => {
        if (mapContainerRef.current && !mapRef.current) {
            mapRef.current = L.map(mapContainerRef.current).setView([51.505, -0.09], 13);
        }
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
    
        map.eachLayer((layer: any) => {
            if (layer instanceof L.TileLayer) {
                map.removeLayer(layer);
            }
        });
    
        const url = theme === 'dark'
            ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
            : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
    
        L.tileLayer(url, {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        }).addTo(map);
    
    }, [theme, mapRef.current]);
    
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;

        // Clear previous CSV/AI layers
        if (polylineRef.current) map.removeLayer(polylineRef.current);
        bumpMarkersRef.current.forEach(marker => map.removeLayer(marker));
        aiMarkersRef.current.forEach(marker => map.removeLayer(marker));
        
        polylineRef.current = null;
        bumpMarkersRef.current.clear();
        aiMarkersRef.current = [];
        selectedMarkerRef.current = null;
        
        if (!csvResult) return;
        
        // Draw CSV data
        if (csvResult.tripCoordinates.length > 0) {
            polylineRef.current = L.polyline(csvResult.tripCoordinates, { color: '#4f46e5' }).addTo(map); // Indigo
        }

        const severities = csvResult.bumps.map(b => b.severityG);
        const minSeverity = severities.length > 0 ? Math.min(...severities) : 0;
        const maxSeverity = severities.length > 0 ? Math.max(...severities) : 1;
        
        csvResult.bumps.forEach(bump => {
            const normalizedSeverity = (bump.severityG - minSeverity) / (maxSeverity - minSeverity || 1);
            const radius = 5 + 15 * normalizedSeverity;
            const color = getSeverityColor(normalizedSeverity);
            const markerOptions = { ...DEFAULT_BUMP_STYLE, radius, fillColor: color, color: color };
            const marker = L.circleMarker([bump.latitude, bump.longitude], markerOptions).addTo(map);
            marker.options.severityColor = color;
            marker.bindTooltip(`<b>Time:</b> ${bump.timestamp.toLocaleTimeString()}<br/><b>Severity:</b> ${bump.severityG.toFixed(3)} g<br/><b>Speed:</b> ${bump.speedKmh.toFixed(2)} km/h`);
            if (onBumpClick) marker.on('click', () => onBumpClick(bump));
            bumpMarkersRef.current.set(bump.index, marker);
        });

        // Draw AI Locations
        if (aiLocations) {
            const iconBaseUrl = 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-';
            const shadowUrl = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png';
            
            const icons: { [key: string]: any } = {
                'School': new L.Icon({ iconUrl: `${iconBaseUrl}violet.png`, shadowUrl, iconSize: [25, 41], iconAnchor: [12, 41], tooltipAnchor: [1, -34], shadowSize: [41, 41] }),
                'Hospital': new L.Icon({ iconUrl: `${iconBaseUrl}red.png`, shadowUrl, iconSize: [25, 41], iconAnchor: [12, 41], tooltipAnchor: [1, -34], shadowSize: [41, 41] }),
                'University': new L.Icon({ iconUrl: `${iconBaseUrl}blue.png`, shadowUrl, iconSize: [25, 41], iconAnchor: [12, 41], tooltipAnchor: [1, -34], shadowSize: [41, 41] }),
                'default': new L.Icon({ iconUrl: `${iconBaseUrl}grey.png`, shadowUrl, iconSize: [25, 41], iconAnchor: [12, 41], tooltipAnchor: [1, -34], shadowSize: [41, 41] })
            };

            const newAiMarkers: any[] = [];
            aiLocations.forEach(loc => {
                const icon = icons[loc.type] || icons.default;
                const marker = L.marker([loc.lat, loc.lng], { icon }).addTo(map);
                marker.bindTooltip(`<b>${loc.name}</b><br/><i>${loc.type}</i>`);
                newAiMarkers.push(marker);
            });
            aiMarkersRef.current = newAiMarkers;
        }
    }, [csvResult, aiLocations, onBumpClick]);
    
    // Effect for fitting bounds on new data or manual trigger
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !csvResult) return;

        const featureGroup = L.featureGroup();
        if (polylineRef.current) featureGroup.addLayer(polylineRef.current);
        bumpMarkersRef.current.forEach(marker => featureGroup.addLayer(marker));
        
        let boundsAreSet = false;
        if (Object.keys(featureGroup._layers).length > 0) {
            const bounds = featureGroup.getBounds();
            if (bounds.isValid()) {
                map.fitBounds(bounds, { padding: [50, 50] });
                boundsAreSet = true;
            }
        }
        
        if (!boundsAreSet && aiLocations && aiLocations.length > 0) {
            const aiGroup = L.featureGroup(aiMarkersRef.current);
            const bounds = aiGroup.getBounds();
            if (bounds.isValid()) {
                map.fitBounds(bounds, { padding: [50, 50] });
            }
        }
    }, [csvResult, zoomToFitTrigger]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        // Deselect previous marker
        if (selectedMarkerRef.current) {
            const prevMarker = selectedMarkerRef.current;
            const originalColor = prevMarker.options.severityColor || '#f03';
            prevMarker.setStyle({
                ...DEFAULT_BUMP_STYLE,
                fillColor: originalColor,
                color: originalColor,
                radius: prevMarker.options.originalRadius
            });
            delete prevMarker.options.originalRadius;
            selectedMarkerRef.current = null;
        }
        // Select new marker
        if (selectedBump) {
            const marker = bumpMarkersRef.current.get(selectedBump.index);
            if (marker) {
                marker.options.originalRadius = marker.getRadius();
                marker.setStyle({...SELECTED_BUMP_STYLE, radius: marker.options.originalRadius + 5 });
                marker.bringToFront();
                selectedMarkerRef.current = marker;
                map.setView([selectedBump.latitude, selectedBump.longitude], 17, { animate: true });
            }
        }
    }, [selectedBump]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        if (livePosition) {
            if (!livePositionMarkerRef.current) {
                livePositionMarkerRef.current = L.circleMarker([livePosition.lat, livePosition.lng], {
                    radius: 8, fillColor: "#2563eb", color: "#fff", weight: 2, opacity: 1, fillOpacity: 1,
                }).addTo(map);
            }
            livePositionMarkerRef.current.setLatLng([livePosition.lat, livePosition.lng]);
            if (!selectedBump) map.panTo([livePosition.lat, livePosition.lng], { animate: true, duration: 0.5 });
        } else if (livePositionMarkerRef.current) {
            map.removeLayer(livePositionMarkerRef.current);
            livePositionMarkerRef.current = null;
        }
    }, [livePosition, selectedBump]);

    return <div ref={mapContainerRef} className="h-full w-full bg-gray-200 dark:bg-gray-800" />;
};

const BumpsTable: React.FC<{
  bumps: Bump[];
  selectedBump: Bump | null;
  onBumpSelect: (bump: Bump) => void;
}> = ({ bumps, selectedBump, onBumpSelect }) => {
  return (
    <div className="flex-grow overflow-y-auto">
      <div className="max-h-96 overflow-y-auto">
        <table className="w-full text-sm text-left text-gray-600 dark:text-gray-400">
          <thead className="text-xs text-gray-500 dark:text-gray-300 uppercase bg-gray-200 dark:bg-gray-700/50 sticky top-0">
            <tr>
              <th scope="col" className="px-4 py-2">Timestamp</th>
              <th scope="col" className="px-4 py-2">Severity (g)</th>
              <th scope="col" className="px-4 py-2">Speed (km/h)</th>
            </tr>
          </thead>
          <tbody>
            {bumps.length > 0 ? bumps.map(bump => (
              <tr key={bump.index} onClick={() => onBumpSelect(bump)} className={`border-b border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer ${selectedBump?.index === bump.index ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-900 dark:text-white' : ''}`}>
                <td className="px-4 py-2 font-mono">{bump.timestamp.toLocaleTimeString()}</td>
                <td className="px-4 py-2 font-mono">{bump.severityG.toFixed(3)}</td>
                <td className="px-4 py-2 font-mono">{bump.speedKmh.toFixed(2)}</td>
              </tr>
            )) : (
              <tr><td colSpan={3} className="text-center py-4 text-gray-500">No bumps detected.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ====================================================================================
// --- ADMIN VIEW COMPONENTS ---
// ====================================================================================
const LoadingSpinner: React.FC<{ message?: string }> = ({ message }) => (
    <div className="absolute inset-0 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm flex flex-col items-center justify-center z-20">
        <svg role="status" className="w-12 h-12 text-gray-400 dark:text-gray-600 animate-spin" viewBox="0 0 100 101" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z" fill="currentColor"/>
            <path d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z" fill="#4f46e5"/>
        </svg>
        {message && <p className="text-xl text-gray-700 dark:text-gray-300 mt-4">{message}</p>}
    </div>
);

const AnalyticsCharts: React.FC<{ result: AnalysisResult | null }> = ({ result }) => {
    const chart1Ref = useRef<HTMLCanvasElement>(null);
    const chart2Ref = useRef<HTMLCanvasElement>(null);
    const chart1Instance = useRef<any>(null);
    const chart2Instance = useRef<any>(null);
    const { theme } = useTheme();

    useEffect(() => {
        if (!result || !result.allRows.length) {
            if (chart1Instance.current) chart1Instance.current.destroy();
            if (chart2Instance.current) chart2Instance.current.destroy();
            return;
        }

        const labels = result.allRows.map(r => r.timestamp);
        const bumpData = result.bumps.map(b => ({
            x: b.timestamp.getTime(),
            y: b.zDetrendedMps2,
        }));
        
        const textColor = theme === 'dark' ? 'rgb(156, 163, 175)' : 'rgb(75, 85, 99)';
        const gridColor = theme === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)';
        const titleColor = theme === 'dark' ? 'rgb(229, 231, 235)' : 'rgb(31, 41, 55)';
        
        const chartOptions = {
            scales: { 
                x: { 
                    type: 'time', 
                    time: { unit: 'second' },
                    ticks: { color: textColor },
                    grid: { color: gridColor }
                },
                y: {
                    ticks: { color: textColor },
                    grid: { color: gridColor }
                }
            }, 
            plugins: { 
                title: { display: true, text: 'Detrended Z-axis Acceleration & Bumps', color: titleColor},
                legend: { labels: { color: textColor } }
            }
        };

        // Chart 1: Detrended Z
        if (chart1Ref.current) {
            if (chart1Instance.current) chart1Instance.current.destroy();
            const ctx = chart1Ref.current.getContext('2d');
            chart1Instance.current = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [{
                        label: 'Detrended Z (m/s²)',
                        data: result.allRows.map(r => r.zDetrended),
                        borderColor: 'rgb(52, 211, 153)',
                        tension: 0.1,
                        pointRadius: 0,
                    }, {
                        label: 'Detected Bumps',
                        data: bumpData,
                        type: 'scatter',
                        backgroundColor: 'rgb(239, 68, 68)',
                        radius: 5,
                    }]
                },
                options: chartOptions
            });
        }
        
        // Chart 2: Raw Z
        if (chart2Ref.current) {
            if (chart2Instance.current) chart2Instance.current.destroy();
            const ctx = chart2Ref.current.getContext('2d');
            chart2Instance.current = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [{
                        label: 'Raw Z (m/s²)',
                        data: result.allRows.map(r => r.zMps2),
                        borderColor: 'rgb(251, 146, 60)',
                        tension: 0.1,
                        pointRadius: 0,
                    }]
                },
                options: {...chartOptions, plugins: {...chartOptions.plugins, title: {display: true, text: 'Raw Z-axis Acceleration', color: titleColor}}}
            });
        }
        
        return () => {
            if (chart1Instance.current) chart1Instance.current.destroy();
            if (chart2Instance.current) chart2Instance.current.destroy();
        };
    }, [result, theme]);

    return (
        <div className="p-4 bg-gray-50 dark:bg-gray-900 grid grid-cols-1 md:grid-cols-2 gap-4 h-full">
            <div className="bg-white dark:bg-gray-800 p-2 rounded-lg shadow"><canvas ref={chart1Ref}></canvas></div>
            <div className="bg-white dark:bg-gray-800 p-2 rounded-lg shadow"><canvas ref={chart2Ref}></canvas></div>
        </div>
    );
};

const DirectionalPad: React.FC<{ onMove: (delta: { dx: number, dy: number }) => void }> = ({ onMove }) => {
    const moveRef = useRef({ dx: 0, dy: 0 });
    const updateMovement = (dx: number, dy: number, isStarting: boolean) => {
        if (isStarting) { if (dx !== 0) moveRef.current.dx = dx; if (dy !== 0) moveRef.current.dy = dy; } 
        else { if (dx !== 0 && moveRef.current.dx === dx) moveRef.current.dx = 0; if (dy !== 0 && moveRef.current.dy === dy) moveRef.current.dy = 0; }
        onMove({ ...moveRef.current });
    };
    const handleStart = (dx: number, dy: number) => (e: React.MouseEvent | React.TouchEvent) => { e.preventDefault(); updateMovement(dx, dy, true); };
    const handleEnd = (dx: number, dy: number) => () => { updateMovement(dx, dy, false); };
    const btnClass = "bg-gray-300 dark:bg-black/40 text-gray-800 dark:text-white rounded-lg p-2 active:bg-gray-400 dark:active:bg-black/60 select-none touch-none flex items-center justify-center";
    return (
        <div className="grid grid-cols-3 grid-rows-3 gap-2 w-40 h-40">
            <div />
            <button className={`${btnClass} col-start-2`} onMouseDown={handleStart(0, -1)} onMouseUp={handleEnd(0, -1)} onMouseLeave={handleEnd(0, -1)} onTouchStart={handleStart(0, -1)} onTouchEnd={handleEnd(0, -1)}> <ArrowUpIcon /> </button>
            <div />
            <button className={`${btnClass} row-start-2`} onMouseDown={handleStart(-1, 0)} onMouseUp={handleEnd(-1, 0)} onMouseLeave={handleEnd(-1, 0)} onTouchStart={handleStart(-1, 0)} onTouchEnd={handleEnd(-1, 0)}> <ArrowLeftIcon /> </button>
            <div />
            <button className={`${btnClass} row-start-2 col-start-3`} onMouseDown={handleStart(1, 0)} onMouseUp={handleEnd(1, 0)} onMouseLeave={handleEnd(1, 0)} onTouchStart={handleStart(1, 0)} onTouchEnd={handleEnd(1, 0)}> <ArrowRightIcon /> </button>
            <div />
            <button className={`${btnClass} row-start-3 col-start-2`} onMouseDown={handleStart(0, 1)} onMouseUp={handleEnd(0, 1)} onMouseLeave={handleEnd(0, 1)} onTouchStart={handleStart(0, 1)} onTouchEnd={handleEnd(0, 1)}> <ArrowDownIcon /> </button>
            <div />
        </div>
    );
};

const SimulationView: React.FC<{ result: AnalysisResult; onStop: () => void; }> = ({ result, onStop }) => {
    const [currentPosition, setCurrentPosition] = useState<{ lat: number; lng: number } | null>(null);
    const [selectedBump, setSelectedBump] = useState<Bump | null>(null);
    const [isAlerting, setIsAlerting] = useState(false);
    const notifiedBumpsRef = useRef<Set<number>>(new Set());
    const movementRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
    const animationFrameId = useRef<number | null>(null);
    
    useEffect(() => {
        if (result.tripCoordinates.length > 0) {
            setCurrentPosition({ lat: result.tripCoordinates[0][0], lng: result.tripCoordinates[0][1] });
        }
    }, [result.tripCoordinates]);
    
    useEffect(() => {
        const animate = () => {
            const { dx, dy } = movementRef.current;
            if (dx !== 0 || dy !== 0) {
                setCurrentPosition(prevPos => {
                    if (!prevPos) return null;
                    const newPos = { lat: prevPos.lat - dy * 0.00003, lng: prevPos.lng + dx * 0.00003 };
                    for (const bump of result.bumps) {
                        if (notifiedBumpsRef.current.has(bump.index)) continue;
                        if (calculateDistance(newPos.lat, newPos.lng, bump.latitude, bump.longitude) <= 10) {
                            if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
                            notifiedBumpsRef.current.add(bump.index);
                            setIsAlerting(true);
                            setTimeout(() => setIsAlerting(false), 500); // Visual "tick" for 500ms
                        }
                    }
                    return newPos;
                });
            }
            animationFrameId.current = requestAnimationFrame(animate);
        };
        animationFrameId.current = requestAnimationFrame(animate);
        return () => { if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current); };
    }, [result.bumps]);

    const handleMovementChange = useCallback((delta: { dx: number, dy: number }) => { movementRef.current = delta; }, []);
    const handleBumpSelect = useCallback((bump: Bump) => {
        setSelectedBump(prev => prev?.index === bump.index ? null : bump);
        if (navigator.vibrate) navigator.vibrate([40, 40, Math.round(Math.min(400, bump.severityG * 100))]);
    }, []);
    
    return (
        <div className={`h-full w-full flex flex-col font-sans bg-gray-100 dark:bg-gray-800 relative overflow-hidden transition-all duration-200 ${isAlerting ? 'border-8 border-red-500' : 'border-8 border-transparent'}`}>
            <MapComponent csvResult={result} aiLocations={null} selectedBump={selectedBump} livePosition={currentPosition} onBumpClick={handleBumpSelect} />
            <div className="absolute top-4 left-4 z-[1000]"><button onClick={onStop} className="flex items-center justify-center p-4 rounded-full shadow-lg text-white bg-red-600 hover:bg-red-700"><StopIcon /><span className="ml-2 font-semibold">Stop Simulation</span></button></div>
            <div className="absolute bottom-24 left-4 z-[1000]"><DirectionalPad onMove={handleMovementChange} /></div>
        </div>
    );
};

const CloudRecordingsList: React.FC<{ onLoadRecording: (rec: SavedRecording) => void; isAnalysisLoading: boolean; }> = ({ onLoadRecording, isAnalysisLoading }) => {
    const [recordings, setRecordings] = useState<RecordingMetadata[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadingId, setLoadingId] = useState<string | null>(null);

    useEffect(() => {
        const fetchRecordings = async () => {
            setIsLoading(true);
            setRecordings(await getRecordingsList());
            setIsLoading(false);
        };
        fetchRecordings();
    }, [isAnalysisLoading]); // Refresh list if analysis starts (e.g. from a file upload) in case new recordings are available
    
    const handleClick = async (id: string) => {
        if (isAnalysisLoading) return;
        setLoadingId(id);
        const fullRecording = await getRecordingData(id);
        if (fullRecording) {
            onLoadRecording(fullRecording);
        } else {
            alert("Error: Could not load recording data.");
        }
        setLoadingId(null);
    };
    
    return (
        <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
            <h3 className="font-semibold text-lg mb-3 border-b border-gray-200 dark:border-gray-700 pb-2 flex items-center gap-2 text-gray-800 dark:text-gray-200"><FolderIcon /> Cloud Recordings</h3>
            <div className="space-y-2 max-h-48 overflow-y-auto relative">
                {isLoading && <div className="absolute inset-0 bg-white/50 dark:bg-gray-800/50 flex items-center justify-center"><LoadingSpinner /></div>}
                {!isLoading && recordings.length > 0 ? recordings.map(rec => (
                    <button key={rec.id} onClick={() => handleClick(rec.id)} disabled={isAnalysisLoading || loadingId === rec.id} className="w-full text-left flex justify-between items-center bg-gray-50 dark:bg-gray-900 p-2 rounded-md shadow-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-wait">
                        <div>
                            <p className="font-semibold text-gray-800 dark:text-gray-200 truncate">{rec.name}</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">{new Date(rec.createdAt).toLocaleString()} | {rec.pointCount} points</p>
                        </div>
                        {loadingId === rec.id && <div className="animate-spin w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full"></div>}
                    </button>
                )) : !isLoading && <p className="text-sm text-gray-500 text-center py-4">No cloud recordings found.</p>}
            </div>
        </div>
    );
};


// --- NEW: ANALYTICS DASHBOARD ---
const AnalyticsView: React.FC = () => {
    const [data, setData] = useState<AnalyticsData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [timeframe, setTimeframe] = useState<7 | 30 | 90>(7);
    const chartRef = useRef<HTMLCanvasElement>(null);
    const chartInstance = useRef<any>(null);
    const { theme } = useTheme();

    const fetchData = useCallback(async () => {
        setIsLoading(true);
        const analyticsData = await webAnalyticsService.getAnalyticsData(timeframe);
        setData(analyticsData);
        setIsLoading(false);
    }, [timeframe]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleCreateDeployment = async () => {
        const version = prompt("Enter a version name for this deployment:", `v${new Date().toISOString().slice(0, 10)}`);
        if (version) {
            const description = prompt("Enter a brief description:", "Updated routes.");
            if (description) {
                webAnalyticsService.addDeployment(version, description);
                fetchData(); // Refresh data to show new deployment
            }
        }
    };

    useEffect(() => {
        if (!chartRef.current || !data) return;

        const deploymentAnnotations = data.deployments.map(dep => ({
            type: 'line',
            scaleID: 'x',
            value: new Date(dep.timestamp).toISOString().split('T')[0],
            borderColor: 'rgb(139, 92, 246)',
            borderWidth: 1,
            borderDash: [5, 5],
            label: {
                content: dep.version,
                display: true,
                position: 'start',
                backgroundColor: 'rgba(139, 92, 246, 0.7)',
                color: 'white',
                font: { size: 10 },
                borderRadius: 4,
                yAdjust: -10,
            }
        }));
        
        const textColor = theme === 'dark' ? 'rgb(156, 163, 175)' : 'rgb(75, 85, 99)';
        const gridColor = theme === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)';
        const titleColor = theme === 'dark' ? 'rgb(229, 231, 235)' : 'rgb(31, 41, 55)';

        if (chartInstance.current) {
            chartInstance.current.destroy();
        }

        chartInstance.current = new Chart(chartRef.current, {
            type: 'bar',
            data: {
                labels: data.pageViewsOverTime.map(d => d.time),
                datasets: [{
                    label: 'Page Views',
                    data: data.pageViewsOverTime.map(d => d.count),
                    backgroundColor: 'rgba(99, 102, 241, 0.6)',
                    borderColor: 'rgb(99, 102, 241)',
                    borderWidth: 1
                }]
            },
            options: {
                scales: { 
                     x: { 
                        type: 'time', 
                        time: { unit: 'day', tooltipFormat: 'MMM d' },
                        ticks: { color: textColor },
                        grid: { color: gridColor }
                    },
                    y: {
                        ticks: { color: textColor },
                        grid: { color: gridColor }
                    }
                },
                plugins: {
                    title: { display: true, text: `Page Views (Last ${timeframe} Days)`, color: titleColor },
                    legend: { labels: { color: textColor } },
                    annotation: { annotations: deploymentAnnotations }
                },
                maintainAspectRatio: false
            }
        });

    }, [data, timeframe, theme]);

    if (isLoading) {
        return <div className="h-full flex items-center justify-center"><LoadingSpinner message="Loading Analytics..." /></div>;
    }

    if (!data || data.totalPageViews === 0) {
        return (
            <div className="text-gray-800 dark:text-white p-8 max-w-4xl mx-auto">
                <h2 className="text-2xl font-bold mb-2">Get Started</h2>
                <p className="text-gray-600 dark:text-gray-400 mb-8">User activity will be displayed here once it's collected.</p>
                <div className="grid md:grid-cols-3 gap-6 text-center">
                    <div className="bg-white dark:bg-gray-800 p-6 rounded-lg border border-gray-200 dark:border-gray-700"><div className="text-lg font-semibold mb-2 flex items-center justify-center gap-2"><span className="flex items-center justify-center w-6 h-6 bg-gray-900 dark:bg-white text-white dark:text-black rounded-full text-sm">1</span>Analytics Enabled</div><p className="text-sm text-gray-600 dark:text-gray-400">The analytics service is active and tracking user sessions automatically.</p></div>
                    <div className="bg-white dark:bg-gray-800 p-6 rounded-lg border border-gray-200 dark:border-gray-700"><div className="text-lg font-semibold mb-2 flex items-center justify-center gap-2"><span className="flex items-center justify-center w-6 h-6 bg-gray-900 dark:bg-white text-white dark:text-black rounded-full text-sm">2</span>Add The React Component</div><p className="text-sm text-gray-600 dark:text-gray-400">The tracking script is injected. No code changes are needed.</p></div>
                    <div className="bg-white dark:bg-gray-800 p-6 rounded-lg border border-gray-200 dark:border-gray-700"><div className="text-lg font-semibold mb-2 flex items-center justify-center gap-2"><span className="flex items-center justify-center w-6 h-6 bg-gray-900 dark:bg-white text-white dark:text-black rounded-full text-sm">3</span>Deploy & Visit Your Site</div><p className="text-sm text-gray-600 dark:text-gray-400">Share the app with testers. Data will appear here as they use it.</p></div>
                </div>
            </div>
        );
    }

    return (
        <div className="p-4 md:p-6 space-y-6 bg-gray-50 dark:bg-gray-900 h-full overflow-y-auto text-gray-800 dark:text-white">
            <div className="flex justify-between items-center">
                <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-200">Web Analytics</h2>
                <div className="flex items-center gap-2 p-1 bg-gray-200 dark:bg-gray-800 rounded-lg">
                    <button onClick={() => setTimeframe(7)} className={`px-3 py-1 text-sm font-semibold rounded-md ${timeframe === 7 ? 'bg-white dark:bg-gray-700 shadow' : 'text-gray-500 dark:text-gray-400'}`}>7 Days</button>
                    <button onClick={() => setTimeframe(30)} className={`px-3 py-1 text-sm font-semibold rounded-md ${timeframe === 30 ? 'bg-white dark:bg-gray-700 shadow' : 'text-gray-500 dark:text-gray-400'}`}>30 Days</button>
                    <button onClick={() => setTimeframe(90)} className={`px-3 py-1 text-sm font-semibold rounded-md ${timeframe === 90 ? 'bg-white dark:bg-gray-700 shadow' : 'text-gray-500 dark:text-gray-400'}`}>90 Days</button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white dark:bg-gray-800 p-5 rounded-lg border border-gray-200 dark:border-gray-700"><h3 className="text-gray-500 dark:text-gray-400">Visitors</h3><p className="text-3xl font-bold">{data.totalVisitors}</p></div>
                <div className="bg-white dark:bg-gray-800 p-5 rounded-lg border border-gray-200 dark:border-gray-700"><h3 className="text-gray-500 dark:text-gray-400">Page Views</h3><p className="text-3xl font-bold">{data.totalPageViews}</p></div>
                <div className="bg-white dark:bg-gray-800 p-5 rounded-lg border border-gray-200 dark:border-gray-700"><h3 className="text-gray-500 dark:text-gray-400">Avg. Session</h3><p className="text-3xl font-bold">{data.avgSessionDurationMinutes} min</p></div>
            </div>

            <div className="bg-white dark:bg-gray-800 p-5 rounded-lg border border-gray-200 dark:border-gray-700 h-80"><canvas ref={chartRef}></canvas></div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                 <div className="bg-white dark:bg-gray-800 p-5 rounded-lg border border-gray-200 dark:border-gray-700">
                    <h3 className="font-semibold mb-3">Top Pages</h3>
                    <ul className="space-y-2 text-sm">
                        {data.viewsByPath.map(({path, count}) => <li key={path} className="flex justify-between items-center"><span className="font-mono text-gray-500 dark:text-gray-400">{path}</span><span className="font-semibold text-gray-800 dark:text-gray-200">{count}</span></li>)}
                    </ul>
                 </div>
                 <div className="bg-white dark:bg-gray-800 p-5 rounded-lg border border-gray-200 dark:border-gray-700">
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="font-semibold">Deployments</h3>
                        <button onClick={handleCreateDeployment} className="flex items-center gap-2 text-sm bg-indigo-600 text-white px-3 py-1 rounded-md hover:bg-indigo-500"><RocketIcon/><span>Log Deployment</span></button>
                    </div>
                    <ul className="space-y-3 text-sm max-h-40 overflow-y-auto">
                        {data.deployments.length > 0 ? data.deployments.map(dep => 
                            <li key={dep.id} className="border-l-2 border-indigo-500 pl-3">
                                <p className="font-bold text-gray-800 dark:text-gray-200">{dep.version} <span className="text-xs font-normal text-gray-600 dark:text-gray-500 ml-2">{new Date(dep.timestamp).toLocaleString()}</span></p>
                                <p className="text-gray-600 dark:text-gray-400">{dep.description}</p>
                            </li>
                        ) : <p className="text-gray-500 text-center">No deployments logged in this period.</p>}
                    </ul>
                 </div>
            </div>

        </div>
    );
};

const CollapsibleSection: React.FC<{ title: string, children: React.ReactNode, startOpen?: boolean }> = ({ title, children, startOpen = false }) => {
    const [isOpen, setIsOpen] = useState(startOpen);
    return (
        <div className="bg-white dark:bg-gray-800 rounded-lg">
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="w-full flex justify-between items-center p-4 text-left font-semibold text-lg text-gray-800 dark:text-gray-200"
            >
                <span>{title}</span>
                <ChevronDownIcon className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
                <div className="px-4 pb-4 border-t border-gray-200 dark:border-gray-700 text-sm text-gray-600 dark:text-gray-300 space-y-3">
                    {children}
                </div>
            )}
        </div>
    );
};

const UserRoutesManager: React.FC<{
    routes: SavedRoute[];
    isLoading: boolean;
    onDelete: (id: string, name: string) => void;
}> = ({ routes, isLoading, onDelete }) => {
    return (
        <div className="space-y-2 max-h-48 overflow-y-auto relative">
            {isLoading && <div className="absolute inset-0 bg-white/50 dark:bg-gray-800/50 flex items-center justify-center"><LoadingSpinner /></div>}
            {!isLoading && routes.length > 0 ? routes.map(route => (
                <div key={route.id} className="w-full flex justify-between items-center bg-gray-50 dark:bg-gray-900 p-2 rounded-md shadow-sm">
                    <div>
                        <p className="font-semibold text-gray-800 dark:text-gray-200 truncate">{route.name}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{new Date(route.createdAt).toLocaleString()} | {route.data.bumps.length} bumps</p>
                    </div>
                    <button onClick={() => onDelete(route.id, route.name)} className="p-1.5 text-gray-500 hover:text-red-600 dark:hover:text-red-500 rounded-full hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors">
                        <TrashIcon />
                    </button>
                </div>
            )) : !isLoading && <p className="text-sm text-gray-500 text-center py-4">No routes saved yet.</p>}
        </div>
    );
};

const AdminDashboard: React.FC<{}> = () => {
  const [settings, setSettings] = useState<Settings>({ zScoreThreshold: 3.5, amplitudeThreshold: 1.5, localWindow: 3 });
  const [csvContents, setCsvContents] = useState<{ text: string, name: string }[] | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [selectedBump, setSelectedBump] = useState<Bump | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>("Analyzing Data...");
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [isChartModalOpen, setIsChartModalOpen] = useState<boolean>(false);
  
  const [isAiSearching, setIsAiSearching] = useState(false);
  const [aiLocations, setAiLocations] = useState<{ lat: number; lng: number; name: string; type: string; }[]>([]);
  const [locationType, setLocationType] = useState('School');
  const [aiSearchRadius, setAiSearchRadius] = useState(3);
  
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
  const [isRoutesLoading, setIsRoutesLoading] = useState<boolean>(true);
  const [saveStatus, setSaveStatus] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  
  const mainMapContainerRef = useRef<HTMLElement>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [zoomToFitCounter, setZoomToFitCounter] = useState(0);

  useEffect(() => {
    const fetchRoutes = async () => {
        setIsRoutesLoading(true);
        try {
            setSavedRoutes(await getRoutes());
        } catch (e) {
            console.error("Failed to fetch routes:", e);
            alert("Could not fetch saved routes.");
        } finally {
            setIsRoutesLoading(false);
        }
    };
    fetchRoutes();
  }, []);

  const handleSaveForUsers = async () => {
    if (!analysisResult) return;
    const name = prompt("Enter a name for this route:", analysisResult.summary.fileName);
    if (!name) return;

    setSaveStatus({ message: 'Saving...', type: 'success' });
    const tempId = `temp_${Date.now()}`;
    const newRouteOptimistic: SavedRoute = {
        id: tempId,
        name,
        createdAt: new Date().toISOString(),
        data: {
            bumps: analysisResult.bumps,
            tripCoordinates: analysisResult.tripCoordinates,
        }
    };

    setSavedRoutes(prev => [newRouteOptimistic, ...prev]);

    try {
        const savedRoute = await saveRoute(name, analysisResult);
        // Replace temporary route with the one from the server
        setSavedRoutes(prev => prev.map(r => r.id === tempId ? savedRoute : r));
        setSaveStatus({ message: 'Route saved successfully!', type: 'success' });
    } catch (e) {
        console.error("Failed to save route:", e);
        setSaveStatus({ message: `Error: ${e instanceof Error ? e.message : 'Unknown error'}`, type: 'error' });
        // Rollback on failure
        setSavedRoutes(prev => prev.filter(r => r.id !== tempId));
    } finally {
        setTimeout(() => setSaveStatus(null), 4000);
    }
  };

  const handleDeleteRoute = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete the route "${name}"? This cannot be undone.`)) return;
    
    const originalRoutes = [...savedRoutes];
    setSavedRoutes(prev => prev.filter(route => route.id !== id));

    try {
        await deleteRoute(id);
        setSaveStatus({ message: 'Route deleted.', type: 'success' });
    } catch (e) {
        console.error("Failed to delete route:", e);
        setSaveStatus({ message: `Error deleting route: ${e instanceof Error ? e.message : 'Unknown'}`, type: 'error' });
        setSavedRoutes(originalRoutes); // Rollback
    } finally {
        setTimeout(() => setSaveStatus(null), 4000);
    }
  };


  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
        setIsLoading(true);
        setLoadingMessage(`Reading ${files.length} file(s)...`);
        setAnalysisResult(null);
        setSelectedBump(null);
        setAiLocations([]);

        const readPromises = Array.from(files).map(file => {
            return new Promise<{ text: string, name: string }>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve({ text: e.target?.result as string, name: file.name });
                reader.onerror = reject;
                reader.readAsText(file);
            });
        });

        Promise.all(readPromises)
            .then(contents => {
                setCsvContents(contents);
            })
            .catch(error => {
                alert(`Error reading files: ${error}`);
                setIsLoading(false);
            });
    }
  };
  
  const handleLoadCloudRecording = (recording: SavedRecording) => {
    setIsLoading(true);
    setLoadingMessage("Processing Cloud Recording...");
    setAnalysisResult(null); 
    setSelectedBump(null);
    setAiLocations([]);
    const csvText = recordedDataToCsvString(recording);
    setCsvContents([{ text: csvText, name: recording.name }]);
  };

  const getCentroid = (coords: [number, number][]): { lat: number, lng: number } | null => {
    if (!coords || coords.length === 0) return null;
    const { lat, lng } = coords.reduce(
        (acc, coord) => {
            acc.lat += coord[0];
            acc.lng += coord[1];
            return acc;
        },
        { lat: 0, lng: 0 }
    );
    return { lat: lat / coords.length, lng: lng / coords.length };
  };

  const handleAiSearch = async () => {
    if (!analysisResult || !analysisResult.tripCoordinates) return;

    const centroid = getCentroid(analysisResult.tripCoordinates);
    if (!centroid) {
        alert("Could not determine the center of the trip to search around.");
        return;
    }

    setIsAiSearching(true);
    setAiLocations([]);
    setLoadingMessage(`Finding nearby ${locationType}s...`);

    try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        const contents = `Find all ${locationType}s within a ${aiSearchRadius} kilometer radius of latitude ${centroid.lat} and longitude ${centroid.lng}.`;

        const responseSchema = {
            type: Type.ARRAY,
            description: "List of locations found.",
            items: {
                type: Type.OBJECT,
                properties: {
                    name: { 
                        type: Type.STRING,
                        description: "The name of the location."
                    },
                    latitude: { 
                        type: Type.NUMBER,
                        description: "The latitude of the location."
                    },
                    longitude: { 
                        type: Type.NUMBER,
                        description: "The longitude of the location."
                    },
                },
                required: ['name', 'latitude', 'longitude']
            }
        };

        const result = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: contents,
            config: {
                responseMimeType: "application/json",
                responseSchema,
            },
        });

        const textResponse = result.text.trim();
        
        if (!textResponse) {
            setAiLocations([]);
            alert(`The AI search completed, but no ${locationType}s were found within ${aiSearchRadius}km.`);
            return;
        }
        
        const resultJson: unknown = JSON.parse(textResponse);

        if (!Array.isArray(resultJson)) {
            throw new Error("The AI response could not be parsed into a valid array.");
        }
        
        const validLocations: AiLocationResponseItem[] = resultJson.filter(isAiLocationResponseItem);
        const invalidItems: unknown[] = resultJson.filter((item): item is unknown => !isAiLocationResponseItem(item));

        if (invalidItems.length > 0) {
            console.warn("Skipped invalid location objects from AI:", invalidItems);
        }

        const locations = validLocations.map((loc) => ({
            name: loc.name,
            type: locationType,
            lat: loc.latitude,
            lng: loc.longitude,
        }));
        
        setAiLocations(locations);
        
        if (locations.length === 0) {
            alert(`The AI search completed, but no ${locationType}s were found within ${aiSearchRadius}km.`);
        }

    } catch (error) {
        console.error("AI Search Error:", error);
        alert(`An error occurred during the AI search. Please check the format of the AI's response or your network connection.\n\nDetails: ${error instanceof Error ? error.message : "An unknown error occurred."}`);
        setAiLocations([]);
    } finally {
        setIsAiSearching(false);
        setLoadingMessage("Analyzing Data...");
    }
  };


  useEffect(() => {
    if (!csvContents || csvContents.length === 0) return;

    const analyzeAll = async () => {
        try {
            setLoadingMessage(`Analyzing ${csvContents.length} file(s)...`);

            const results: AnalysisResult[] = [];
            for (const content of csvContents) {
                const onProgress = (message: string) => setLoadingMessage(`[${content.name}] ${message}`);
                const parsed = await parseCsv(content.text, content.name, onProgress);
                results.push(analyzeData(parsed.data, settings, parsed.summary));
            }

            if (results.length === 1) {
                setAnalysisResult(results[0]);
            } else {
                const mergedResult: AnalysisResult = results.reduce((acc, result) => {
                    acc.summary.rowCount += result.summary.rowCount;
                    acc.summary.durationSeconds += result.summary.durationSeconds;
                    acc.summary.bumpsDetected += result.summary.bumpsDetected;
                    acc.bumps.push(...result.bumps);
                    acc.tripCoordinates.push(...result.tripCoordinates);
                    acc.allRows.push(...result.allRows);
                    return acc;
                }, {
                    summary: {
                        fileName: `${results.length} files`,
                        rowCount: 0,
                        durationSeconds: 0,
                        samplingRateHz: results[0]?.summary.samplingRateHz || 0,
                        bumpsDetected: 0,
                    },
                    bumps: [],
                    tripCoordinates: [],
                    allRows: [],
                });
                mergedResult.bumps.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
                mergedResult.allRows.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
                setAnalysisResult(mergedResult);
            }
        } catch (e) {
            alert(`Analysis Error: ${e instanceof Error ? e.message : 'Unknown error'}`);
            setCsvContents(null);
        } finally {
            setIsLoading(false);
            setLoadingMessage("Analyzing Data...");
        }
    };
    
    setIsLoading(true);
    analyzeAll();
    
  }, [csvContents, settings]);
  
  const handleBumpSelect = useCallback((bump: Bump) => {
    setSelectedBump(prev => prev?.index === bump.index ? null : bump);
    if (navigator.vibrate) navigator.vibrate([40, 40, Math.round(Math.min(400, bump.severityG * 100))]);
  }, []);

  const handleToggleFullScreen = () => {
    if (!mainMapContainerRef.current) return;
    if (!document.fullscreenElement) {
        mainMapContainerRef.current.requestFullscreen().catch(err => {
            alert(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
        });
    } else {
        document.exitFullscreen();
    }
  };

  useEffect(() => {
      const onFullScreenChange = () => setIsFullScreen(!!document.fullscreenElement);
      document.addEventListener('fullscreenchange', onFullScreenChange);
      return () => document.removeEventListener('fullscreenchange', onFullScreenChange);
  }, []);

  if (isSimulating && analysisResult) {
      return <SimulationView result={analysisResult} onStop={() => setIsSimulating(false)} />;
  }

  return (
    <div className="h-full w-full bg-gray-50 dark:bg-gray-900 flex flex-col font-sans text-gray-800 dark:text-gray-200">
        <div className="flex flex-grow overflow-hidden flex-col md:flex-row">
            <aside className="w-full md:w-[400px] bg-white/50 dark:bg-gray-800/50 shadow-lg p-4 flex flex-col flex-shrink-0 overflow-y-auto space-y-4">
                 <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
                    <h3 className="font-semibold text-lg mb-3 border-b border-gray-200 dark:border-gray-700 pb-2 flex items-center gap-2"><UploadIcon /> Upload Log File(s)</h3>
                    <label className="w-full cursor-pointer flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 text-white rounded-lg shadow-lg hover:bg-indigo-500 transition-colors">
                        <span>Select CSV File(s)</span>
                        <input type="file" accept=".csv" onChange={handleFileChange} className="hidden" multiple />
                    </label>
                </div>
                <CloudRecordingsList onLoadRecording={handleLoadCloudRecording} isAnalysisLoading={isLoading}/>
                
                {analysisResult && (
                    <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
                        <h3 className="font-semibold text-lg mb-3 border-b border-gray-200 dark:border-gray-700 pb-2">Save & Manage Route</h3>
                         <button onClick={handleSaveForUsers} disabled={!analysisResult || isLoading} className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 text-white rounded-lg shadow-lg hover:bg-indigo-500 transition-colors disabled:bg-gray-500">
                           <SaveIcon />
                           <span>Save Current Analysis as Route</span>
                        </button>
                        {saveStatus && <p className={`text-sm mt-2 text-center ${saveStatus.type === 'error' ? 'text-red-500' : 'text-green-500'}`}>{saveStatus.message}</p>}
                    </div>
                )}
                 <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
                    <h3 className="font-semibold text-lg mb-3 border-b border-gray-200 dark:border-gray-700 pb-2">Manage Saved Routes</h3>
                    <UserRoutesManager routes={savedRoutes} isLoading={isRoutesLoading} onDelete={handleDeleteRoute} />
                 </div>

                <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
                    <h3 className="font-semibold text-lg mb-3 border-b border-gray-200 dark:border-gray-700 pb-2">Nearby Locations</h3>
                     <div className="space-y-3">
                        <p className="text-xs text-gray-500 dark:text-gray-400">Find points of interest around your uploaded route.</p>
                        <div>
                            <label htmlFor="locationType" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Location Type</label>
                            <select
                                id="locationType"
                                value={locationType}
                                onChange={e => setLocationType(e.target.value)}
                                className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-white shadow-sm p-2"
                                disabled={!analysisResult}
                            >
                                <option value="School">Schools</option>
                                <option value="Hospital">Hospitals</option>
                                <option value="University">Universities</option>
                            </select>
                        </div>
                        <div className="flex items-center gap-2">
                           <div className="flex-grow">
                             <label htmlFor="aiSearchRadius" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Search Radius (km)</label>
                             <input 
                                 type="number" 
                                 id="aiSearchRadius"
                                 value={aiSearchRadius} 
                                 onChange={e => setAiSearchRadius(parseFloat(e.target.value))}
                                 min="1" max="50" step="1"
                                 className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-white shadow-sm p-2"
                                 disabled={!analysisResult}
                             />
                           </div>
                            <button onClick={handleAiSearch} disabled={isAiSearching || isLoading || !analysisResult} className="self-end p-2 bg-indigo-600 text-white rounded-lg shadow-lg hover:bg-indigo-500 transition-colors disabled:bg-gray-600 disabled:cursor-wait">
                                <SearchIcon />
                            </button>
                        </div>
                        {!analysisResult && <p className="text-xs text-gray-500 italic mt-1">Upload a CSV file first to enable location search.</p>}
                    </div>
                </div>

                <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
                    <h3 className="font-semibold text-lg mb-3 border-b border-gray-200 dark:border-gray-700 pb-2">Detection Settings</h3>
                    <div className="space-y-3">
                        <div><label htmlFor="zScoreThreshold" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Z-score Threshold</label><input type="number" id="zScoreThreshold" name="zScoreThreshold" value={settings.zScoreThreshold} onChange={e => setSettings({...settings, zScoreThreshold: parseFloat(e.target.value)})} step="0.1" className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 shadow-sm p-2"/></div>
                        <div><label htmlFor="amplitudeThreshold" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Amplitude Threshold (m/s²)</label><input type="number" id="amplitudeThreshold" name="amplitudeThreshold" value={settings.amplitudeThreshold} onChange={e => setSettings({...settings, amplitudeThreshold: parseFloat(e.target.value)})} step="0.1" className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 shadow-sm p-2"/></div>
                        <div><label htmlFor="localWindow" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Local Window (samples)</label><input type="number" id="localWindow" name="localWindow" value={settings.localWindow} onChange={e => setSettings({...settings, localWindow: parseInt(e.target.value)})} step="1" min="1" className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 shadow-sm p-2"/></div>
                    </div>
                </div>

                <CollapsibleSection title="How Detection Works">
                    <p><strong>Severity (g):</strong> Measures the peak force of a bump in "G's," where 1g is Earth's gravity. Higher values mean a more severe jolt.</p>
                    <p><strong>Z-score Threshold:</strong> A statistical filter to distinguish significant bumps from normal road noise. It flags events that are highly unusual compared to recent vibrations.</p>
                    <p><strong>Amplitude Threshold (m/s²):</strong> A physical filter that ensures only events with a minimum force are flagged, preventing false positives from tiny but statistically unusual events.</p>
                    <p><strong>Local Window:</strong> Prevents a single long bump from being counted multiple times by finding the single highest peak within a small time window.</p>
                </CollapsibleSection>
                
                {analysisResult && aiLocations.length > 0 && (
                     <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
                        <h3 className="font-semibold text-lg mb-2">{aiLocations.length} {locationType}s found</h3>
                        <ul className="text-sm space-y-1 max-h-32 overflow-y-auto bg-gray-50 dark:bg-gray-900 p-2 rounded-md border border-gray-200 dark:border-gray-700">
                            {aiLocations.map((loc, i) => <li key={i} className="truncate" title={loc.name}>{loc.name}</li>)}
                        </ul>
                    </div>
                )}


                {analysisResult && (
                <>
                    <div className="p-4 bg-white dark:bg-gray-800 rounded-lg">
                        <h3 className="font-semibold text-lg mb-3 border-b border-gray-200 dark:border-gray-700 pb-2">File Summary</h3>
                        <ul className="space-y-1 text-sm text-gray-700 dark:text-gray-300"><li className="flex justify-between"><span>File Name:</span> <span className="font-mono truncate">{analysisResult.summary.fileName}</span></li><li className="flex justify-between"><span>Bumps Detected:</span> <span className="font-mono font-bold text-indigo-500 dark:text-indigo-400">{analysisResult.summary.bumpsDetected}</span></li></ul>
                    </div>
                    <div className="flex-grow flex flex-col overflow-y-auto bg-white dark:bg-gray-800 rounded-lg">
                        <div className="p-4 sticky top-0 flex-shrink-0">
                            <h3 className="font-semibold text-lg">Detected Bumps</h3>
                        </div>
                        <div className="flex-grow overflow-y-auto"><BumpsTable bumps={analysisResult.bumps} selectedBump={selectedBump} onBumpSelect={handleBumpSelect} /></div>
                    </div>
                    <div className="pt-4 border-t border-gray-200 dark:border-gray-700 space-y-2 flex-shrink-0">
                         <button onClick={() => setIsChartModalOpen(true)} className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-600 dark:bg-gray-700 text-white rounded-lg shadow-lg hover:bg-gray-500 dark:hover:bg-gray-600 transition-colors"><ChartIcon />Show Analytics Charts</button>
                        <button onClick={() => setIsSimulating(true)} disabled={analysisResult.bumps.length === 0} className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 text-white rounded-lg shadow-lg hover:bg-blue-700 disabled:bg-gray-500 transition-colors"><SimulateIcon />Test Route (Simulate)</button>
                    </div>
                </>
                )}
            </aside>
            <main ref={mainMapContainerRef} className="flex-grow relative h-96 md:h-auto bg-gray-200 dark:bg-gray-800">
                {(isLoading || isAiSearching) && <LoadingSpinner message={loadingMessage} />}
                
                { !analysisResult && !isLoading && !isAiSearching && (
                    <div className="h-full flex flex-col items-center justify-center text-gray-500 text-lg p-4 text-center">
                    <AdminIcon />
                    <span className="mt-2">Load a recording or upload a CSV to begin</span>
                    </div>
                )}

                { analysisResult && (
                    <>
                        <MapComponent csvResult={analysisResult} aiLocations={aiLocations} selectedBump={selectedBump} onBumpClick={handleBumpSelect} zoomToFitTrigger={zoomToFitCounter} />
                        <div className="absolute top-2 right-2 z-[1000] flex flex-col gap-2">
                             <button onClick={() => setZoomToFitCounter(c => c + 1)} title="Zoom to Fit" className="p-2 bg-white/50 dark:bg-gray-900/50 backdrop-blur-sm rounded-md shadow-md text-gray-800 dark:text-gray-200 hover:bg-white/80 dark:hover:bg-gray-800 transition-colors">
                                <ZoomToFitIcon />
                            </button>
                            <button onClick={handleToggleFullScreen} title={isFullScreen ? "Exit Full Screen" : "Full Screen"} className="p-2 bg-white/50 dark:bg-gray-900/50 backdrop-blur-sm rounded-md shadow-md text-gray-800 dark:text-gray-200 hover:bg-white/80 dark:hover:bg-gray-800 transition-colors">
                                {isFullScreen ? <ExitFullScreenIcon /> : <FullScreenIcon />}
                            </button>
                        </div>
                    </>
                )}

            </main>
        </div>
        {isChartModalOpen && analysisResult && (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[2000] flex items-center justify-center p-4">
                <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-2xl w-full max-w-6xl h-full max-h-[90vh] relative flex flex-col">
                    <button onClick={() => setIsChartModalOpen(false)} className="absolute -top-3 -right-3 z-10 bg-gray-300 dark:bg-gray-700 rounded-full p-1 shadow-lg text-gray-700 dark:text-gray-300 hover:text-red-500">
                        <CloseIcon />
                    </button>
                    <h2 className="text-xl font-bold p-4 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">Analytics Charts</h2>
                    <div className="flex-grow overflow-auto p-4">
                        <AnalyticsCharts result={analysisResult} />
                    </div>
                </div>
            </div>
        )}
    </div>
  );
}

const AdminView: React.FC<{ onLogout: () => void }> = ({ onLogout }) => {
    const [activeTab, setActiveTab] = useState<'dashboard' | 'analytics'>('dashboard');

    return (
        <div className="h-full w-full bg-gray-50 dark:bg-gray-900 flex flex-col font-sans">
            <header className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm border-b border-gray-200 dark:border-gray-700 shadow-md p-4 flex justify-between items-center z-10 flex-shrink-0">
                <div className="flex items-center gap-4">
                    <h1 className="text-xl md:text-2xl font-bold text-gray-800 dark:text-gray-200">Admin Panel</h1>
                    <nav className="flex items-center gap-2 p-1 bg-gray-200 dark:bg-gray-900 rounded-lg">
                        <button onClick={() => setActiveTab('dashboard')} className={`flex items-center gap-2 px-3 py-1.5 text-sm font-semibold rounded-md transition-colors ${activeTab === 'dashboard' ? 'bg-white dark:bg-gray-700 shadow text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'}`}>
                            <DashboardIcon /> G-Meter Dashboard
                        </button>
                        <button onClick={() => setActiveTab('analytics')} className={`flex items-center gap-2 px-3 py-1.5 text-sm font-semibold rounded-md transition-colors ${activeTab === 'analytics' ? 'bg-white dark:bg-gray-700 shadow text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'}`}>
                            <AnalyticsIcon /> Web Analytics
                        </button>
                    </nav>
                </div>
                <div className="flex items-center gap-2">
                    <ThemeToggle />
                    <button onClick={onLogout} className="px-3 py-2 text-sm md:text-base bg-gray-500 dark:bg-gray-600 text-white rounded-md hover:bg-gray-400 dark:hover:bg-gray-500 transition-colors">Logout</button>
                </div>
            </header>
            <div className="flex-grow overflow-auto">
                {activeTab === 'dashboard' && <AdminDashboard />}
                {activeTab === 'analytics' && <AnalyticsView />}
            </div>
        </div>
    );
};


// ====================================================================================
// --- USER VIEW COMPONENTS ---
// ====================================================================================
const useGeolocation = (isTracking: boolean) => {
    const [location, setLocation] = useState<{ lat: number; lng: number; speed: number | null; heading: number | null } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const watchIdRef = useRef<number | null>(null);

    useEffect(() => {
        if (!isTracking) {
            if (watchIdRef.current !== null) {
                navigator.geolocation.clearWatch(watchIdRef.current);
                watchIdRef.current = null;
            }
            return;
        }

        watchIdRef.current = navigator.geolocation.watchPosition(
            (pos) => {
                setLocation({ 
                    lat: pos.coords.latitude, 
                    lng: pos.coords.longitude,
                    speed: pos.coords.speed,
                    heading: pos.coords.heading,
                });
                setError(null);
            },
            (err) => setError(err.message),
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        );

        return () => {
            if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
        };
    }, [isTracking]);

    return { location, error };
};

const Speedometer: React.FC<{ speedKmh: number }> = ({ speedKmh }) => (
    <div className="bg-black/50 backdrop-blur-sm text-white p-4 rounded-lg text-center shadow-lg">
        <div className="text-5xl font-mono font-bold tracking-tight">
            {speedKmh.toFixed(0)}
        </div>
        <div className="text-sm font-semibold uppercase tracking-widest text-gray-300">
            km/h
        </div>
    </div>
);

const TripInfoPanel: React.FC<{ distanceMeters: number; bumpsRemaining: number }> = ({ distanceMeters, bumpsRemaining }) => {
    const distanceKm = (distanceMeters / 1000).toFixed(2);
    return (
        <div className="bg-black/50 backdrop-blur-sm text-white p-4 rounded-lg space-y-3 shadow-lg w-40">
            <div>
                <div className="text-xs uppercase text-gray-300">Distance</div>
                <div className="text-2xl font-mono font-bold">{distanceKm} <span className="text-lg">km</span></div>
            </div>
            <div>
                <div className="text-xs uppercase text-gray-300">Bumps Remaining</div>
                <div className="text-2xl font-mono font-bold">{bumpsRemaining}</div>
            </div>
        </div>
    );
};

const SampleSpaceModal: React.FC<{ result: AnalysisResult; onClose: () => void }> = ({ result, onClose }) => {
    const sampleRows = result.allRows.slice(0, 20);
    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[2000] flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] relative flex flex-col">
                <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
                    <h2 className="text-xl font-bold text-gray-800 dark:text-white">Raw Data Sample</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-red-500"><CloseIcon /></button>
                </div>
                <div className="flex-grow overflow-auto">
                    <table className="w-full text-sm text-left text-gray-600 dark:text-gray-400">
                        <thead className="text-xs text-gray-500 dark:text-gray-300 uppercase bg-gray-100 dark:bg-gray-700/50 sticky top-0">
                            <tr>
                                <th scope="col" className="px-4 py-2">Timestamp</th>
                                <th scope="col" className="px-4 py-2">Raw Z (m/s²)</th>
                                <th scope="col" className="px-4 py-2">Detrended Z</th>
                                <th scope="col" className="px-4 py-2">Robust Z-Score</th>
                                <th scope="col" className="px-4 py-2">Speed (km/h)</th>
                            </tr>
                        </thead>
                        <tbody className="font-mono">
                            {sampleRows.map((row, index) => (
                                <tr key={index} className="border-b border-gray-200 dark:border-gray-700">
                                    <td className="px-4 py-2">{row.timestamp.toLocaleTimeString('en-GB', { hour12: false })}.{row.timestamp.getMilliseconds().toString().padStart(3, '0')}</td>
                                    <td className="px-4 py-2">{row.zMps2.toFixed(3)}</td>
                                    <td className="px-4 py-2">{row.zDetrended?.toFixed(3) ?? 'N/A'}</td>
                                    <td className="px-4 py-2">{row.robustZ?.toFixed(3) ?? 'N/A'}</td>
                                    <td className="px-4 py-2">{row.speedKmh.toFixed(2)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

const SettingsModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    settings: Settings;
    onSettingsChange: (newSettings: Settings) => void;
}> = ({ isOpen, onClose, settings, onSettingsChange }) => {
    const [localSettings, setLocalSettings] = useState(settings);

    useEffect(() => {
        setLocalSettings(settings);
    }, [settings, isOpen]);

    if (!isOpen) return null;

    const handleApply = () => {
        onSettingsChange(localSettings);
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[2000] flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-2xl w-full max-w-md relative flex flex-col">
                <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
                    <h2 className="text-xl font-bold text-gray-800 dark:text-white">Detection Settings</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-red-500"><CloseIcon /></button>
                </div>
                <div className="p-6 space-y-4">
                    <div><label htmlFor="zScoreThresholdUser" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Z-score Threshold</label><input type="number" id="zScoreThresholdUser" value={localSettings.zScoreThreshold} onChange={e => setLocalSettings({...localSettings, zScoreThreshold: parseFloat(e.target.value)})} step="0.1" className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 shadow-sm p-2"/></div>
                    <div><label htmlFor="amplitudeThresholdUser" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Amplitude Threshold (m/s²)</label><input type="number" id="amplitudeThresholdUser" value={localSettings.amplitudeThreshold} onChange={e => setLocalSettings({...localSettings, amplitudeThreshold: parseFloat(e.target.value)})} step="0.1" className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 shadow-sm p-2"/></div>
                    <div><label htmlFor="localWindowUser" className="block text-sm font-medium text-gray-600 dark:text-gray-300">Local Window (samples)</label><input type="number" id="localWindowUser" value={localSettings.localWindow} onChange={e => setLocalSettings({...localSettings, localWindow: parseInt(e.target.value)})} step="1" min="1" className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 shadow-sm p-2"/></div>
                </div>
                <div className="p-4 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-200 dark:border-gray-700 flex justify-end gap-3">
                    <button onClick={onClose} className="px-4 py-2 bg-gray-200 dark:bg-gray-600 text-gray-800 dark:text-white rounded-md hover:bg-gray-300 dark:hover:bg-gray-500">Cancel</button>
                    <button onClick={handleApply} className="px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-500">Apply Changes</button>
                </div>
            </div>
        </div>
    );
};


const UserView: React.FC<{ onLogout: () => void }> = ({ onLogout }) => {
    const [parsedData, setParsedData] = useState<{ data: CsvRow[], summary: AnalysisResult['summary']} | null>(null);
    const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
    const [userSettings, setUserSettings] = useState<Settings>({ zScoreThreshold: 3.5, amplitudeThreshold: 1.5, localWindow: 3 });
    const [isLoading, setIsLoading] = useState(false);
    const [loadingMessage, setLoadingMessage] = useState<string>('');
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [isDriving, setIsDriving] = useState(false);
    const { location: currentLocation, error: geoError } = useGeolocation(isDriving);
    const notifiedBumpsRef = useRef<Set<number>>(new Set());
    const [alertInfo, setAlertInfo] = useState<{ severity: number; distance: number; time: number } | null>(null);
    const alertTimeoutRef = useRef<any>(null);
    
    const [tripStats, setTripStats] = useState({ distanceMeters: 0 });
    const prevLocationRef = useRef<{ lat: number; lng: number } | null>(null);

    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const [isSampleSpaceOpen, setIsSampleSpaceOpen] = useState(false);
    const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

     useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (event.target) {
            event.target.value = '';
        }
        if (!file) return;

        setIsLoading(true);
        setAnalysisResult(null);
        setParsedData(null);
        setTripStats({ distanceMeters: 0 });
        prevLocationRef.current = null;
        notifiedBumpsRef.current.clear();

        try {
            const text = await file.text();
            
            const onProgress = (message: string) => setLoadingMessage(message);
            setLoadingMessage(`Parsing ${file.name}...`);
            const parsed = await parseCsv(text, file.name, onProgress);
            setParsedData(parsed);

        } catch (e) {
            alert(`Analysis Error: ${e instanceof Error ? e.message : 'Unknown error'}`);
            setIsLoading(false);
        }
    };
    
    useEffect(() => {
        if (!parsedData) return;
        setIsLoading(true);
        setLoadingMessage('Analyzing with current settings...');
        const result = analyzeData(parsedData.data, userSettings, parsedData.summary);
        setAnalysisResult(result);
        setIsLoading(false);
        setLoadingMessage('');
    }, [parsedData, userSettings]);


    const handleEndRoute = () => {
        setAnalysisResult(null);
        setParsedData(null);
        setIsDriving(false);
    };

    useEffect(() => {
        if (alertTimeoutRef.current) {
            clearTimeout(alertTimeoutRef.current);
            alertTimeoutRef.current = null;
        }

        if (!currentLocation || !analysisResult || !isDriving) {
            setAlertInfo(null);
            return;
        }

        // Update trip distance
        if (prevLocationRef.current) {
            const distanceDelta = calculateDistance(
                prevLocationRef.current.lat,
                prevLocationRef.current.lng,
                currentLocation.lat,
                currentLocation.lng
            );
            if (distanceDelta > 0.5) { // Only update if moved a meaningful amount
                setTripStats(prev => ({ ...prev, distanceMeters: prev.distanceMeters + distanceDelta }));
            }
        }
        prevLocationRef.current = { lat: currentLocation.lat, lng: currentLocation.lng };


        const { lat, lng, speed, heading } = currentLocation;
        
        if (speed === null || heading === null || speed < 1.39) { // ~5 km/h
             setAlertInfo(null);
             return;
        }
        
        const WARNING_TIME_SECONDS = 3;
        const MIN_WARNING_DISTANCE_METERS = 20;
        const MAX_ANGLE_DIFFERENCE_DEGREES = 45;

        let closestBumpInPath: { bump: Bump, distance: number } | null = null;
        
        for (const bump of analysisResult.bumps) {
            if (notifiedBumpsRef.current.has(bump.index)) continue;

            const distance = calculateDistance(lat, lng, bump.latitude, bump.longitude);
            const warningDistance = Math.max(MIN_WARNING_DISTANCE_METERS, speed * WARNING_TIME_SECONDS);

            if (distance <= warningDistance) {
                const bearingToBump = calculateBearing(lat, lng, bump.latitude, bump.longitude);
                const angleDiff = Math.abs(bearingToBump - heading);
                const normalizedAngleDiff = Math.min(angleDiff, 360 - angleDiff);

                if (normalizedAngleDiff <= MAX_ANGLE_DIFFERENCE_DEGREES) {
                    if (!closestBumpInPath || distance < closestBumpInPath.distance) {
                        closestBumpInPath = { bump, distance };
                    }
                }
            }
        }

        if (closestBumpInPath) {
            const { bump, distance } = closestBumpInPath;
            const timeToImpact = speed > 0 ? distance / speed : Infinity;

            if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
            setAlertInfo({ severity: bump.severityG, distance, time: timeToImpact });
            
            notifiedBumpsRef.current.add(bump.index);

            const timeToClear = (timeToImpact * 1000) + 3000;
            alertTimeoutRef.current = setTimeout(() => {
                setAlertInfo(null);
            }, timeToClear);
        } else {
            setAlertInfo(null);
        }

    }, [currentLocation, analysisResult, isDriving]);

    const handleToggleDriving = () => {
        if (!isDriving) {
            notifiedBumpsRef.current.clear();
            setAlertInfo(null);
            setTripStats({ distanceMeters: 0 });
            prevLocationRef.current = currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : null;
        }
        setIsDriving(prev => !prev);
    };

    if (isLoading) {
        return (
            <div className="h-full w-full flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                <LoadingSpinner message={loadingMessage || 'Loading...'} />
            </div>
        );
    }
    
    if (!analysisResult) {
        return (
            <div className="h-full w-full flex flex-col bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-white p-4">
                <header className="flex justify-between items-center flex-shrink-0 mb-6">
                    <h1 className="text-2xl font-bold">User Mode</h1>
                    <div className="flex items-center gap-2">
                        <ThemeToggle />
                        <button onClick={onLogout} className="px-4 py-2 bg-gray-600 dark:bg-gray-700 text-white rounded-md hover:bg-gray-500 dark:hover:bg-gray-600 transition-colors">Back to Login</button>
                    </div>
                </header>
                <div className="flex-grow flex flex-col items-center justify-center text-center">
                    <UserIcon />
                    <h2 className="text-2xl font-bold my-4">Ready to Drive?</h2>
                    <p className="max-w-md text-gray-500 dark:text-gray-400 mb-8">Upload a CSV log file to start navigating your route and receive bump alerts.</p>
                    <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center justify-center gap-2 px-6 py-4 bg-indigo-600 text-white rounded-lg shadow-lg hover:bg-indigo-500 transition-colors"
                    >
                        <UploadIcon />
                        <span>Upload Route File</span>
                    </button>
                    <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".csv" className="hidden" />
                </div>
            </div>
        );
    }

    const bumpsRemaining = analysisResult.bumps.length - notifiedBumpsRef.current.size;
    
    return (
        <div className="h-full w-full relative bg-gray-200 dark:bg-gray-800">
            {isSampleSpaceOpen && <SampleSpaceModal result={analysisResult} onClose={() => setIsSampleSpaceOpen(false)} />}
            <SettingsModal isOpen={isSettingsModalOpen} onClose={() => setIsSettingsModalOpen(false)} settings={userSettings} onSettingsChange={setUserSettings} />
            <MapComponent csvResult={analysisResult} aiLocations={null} selectedBump={null} livePosition={currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : undefined} />
            
            {isDriving && alertInfo && (
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[1001] bg-red-600/90 text-white p-6 sm:p-8 rounded-2xl shadow-2xl text-center animate-pulse backdrop-blur-sm">
                    <h2 className="text-4xl sm:text-5xl font-extrabold tracking-wider uppercase">Bump Ahead!</h2>
                    <p className="text-xl sm:text-2xl mt-2">Severity: {alertInfo.severity.toFixed(2)} g</p>
                    <p className="text-lg sm:text-xl mt-1">in {alertInfo.distance.toFixed(0)}m ({alertInfo.time.toFixed(1)}s)</p>
                </div>
            )}

            <div className="absolute top-4 left-4 z-[1000] flex gap-2">
                <button onClick={handleEndRoute} className="px-4 py-2 bg-white/80 dark:bg-gray-700/80 backdrop-blur-sm text-gray-800 dark:text-white rounded-md hover:bg-white dark:hover:bg-gray-600 transition-colors shadow-md">Load New Route</button>
                <button onClick={onLogout} className="px-4 py-2 bg-white/80 dark:bg-gray-700/80 backdrop-blur-sm text-gray-800 dark:text-white rounded-md hover:bg-white dark:hover:bg-gray-600 transition-colors shadow-md">Logout</button>
            </div>
             <div className="absolute top-4 right-4 z-[1000] flex items-center gap-2">
                 <div className="relative" ref={menuRef}>
                    <button onClick={() => setIsMenuOpen(prev => !prev)} className="p-2 rounded-full text-gray-600 dark:text-gray-300 bg-white/80 dark:bg-gray-700/80 backdrop-blur-sm hover:bg-white dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 shadow-md">
                        <OptionsIcon />
                    </button>
                    {isMenuOpen && (
                        <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-gray-800 rounded-md shadow-lg py-1 border border-gray-200 dark:border-gray-700">
                            <a href="#" onClick={(e) => { e.preventDefault(); setIsSettingsModalOpen(true); setIsMenuOpen(false); }} className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"><SettingsIcon /> Detection Settings</a>
                            <a href="#" onClick={(e) => { e.preventDefault(); setIsSampleSpaceOpen(true); setIsMenuOpen(false); }} className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"><ChartIcon /> Sample Space</a>
                        </div>
                    )}
                </div>
                <ThemeToggle />
            </div>

            <div className="absolute bottom-10 right-4 z-[1000] flex flex-col items-end gap-4">
                {isDriving && (
                    <>
                        <TripInfoPanel distanceMeters={tripStats.distanceMeters} bumpsRemaining={bumpsRemaining} />
                        <Speedometer speedKmh={(currentLocation?.speed ?? 0) * 3.6} />
                    </>
                )}
            </div>

            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-[1000]">
                <button onClick={handleToggleDriving} className={`flex items-center justify-center px-6 py-4 sm:px-8 sm:py-6 rounded-full shadow-2xl text-white text-xl sm:text-2xl font-bold transition-all duration-300 ${isDriving ? 'bg-red-600 hover:bg-red-700 animate-pulse' : 'bg-green-600 hover:bg-green-700'}`}>
                    {isDriving ? <StopIcon /> : <StartIcon />}
                    <span className="ml-3">{isDriving ? 'Stop Driving' : 'Start Driving'}</span>
                </button>
            </div>
            {geoError && <div className="absolute top-4 right-4 z-[1000] bg-red-500/80 text-white p-3 rounded-lg shadow-lg">GPS Error: {geoError}</div>}
        </div>
    );
};


// ====================================================================================
// --- RECORDER VIEW COMPONENTS ---
// ====================================================================================
const useSensorRecorder = (isRecording: boolean, onData: (row: RecordedRow) => void) => {
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string>("Initializing...");
    const latestSensorData = useRef({ x: 0, y: 0, z: 0 });
    const latestGpsData = useRef<Partial<GeolocationCoordinates>>({});
    const SAMPLING_FREQUENCY_HZ = 60;

    useEffect(() => {
        if (!isRecording) return;
        
        let intervalId: number;
        let watchId: number;
        let sensor: any; // LinearAccelerationSensor
        
        const startRecording = async () => {
            if (!('LinearAccelerationSensor' in window)) {
                setError("Motion sensors (LinearAccelerationSensor) not supported on this device/browser.");
                setStatus("Error"); return;
            }
             if (!('geolocation' in navigator)) {
                setError("Geolocation is not supported on this device/browser.");
                setStatus("Error"); return;
            }

            try {
                const motionPerms = await navigator.permissions.query({ name: 'accelerometer' as PermissionName });
                if (motionPerms.state === 'denied') {
                    setError("Motion sensor permission has been denied.");
                    setStatus("Permissions denied"); return;
                }
            } catch (e) { console.warn("Permissions API not fully supported for accelerometer, proceeding."); }
            
            setStatus("Waiting for sensor data...");

            try {
                // @ts-ignore
                sensor = new LinearAccelerationSensor({ frequency: SAMPLING_FREQUENCY_HZ });
                sensor.addEventListener('reading', () => { 
                    latestSensorData.current.x = sensor.x ?? 0;
                    latestSensorData.current.y = sensor.y ?? 0;
                    latestSensorData.current.z = sensor.z ?? 0;
                });
                sensor.addEventListener('error', (event: any) => { setError(`Sensor Error: ${event.error.name} - ${event.error.message}`); sensor.stop(); });
                sensor.start();
            } catch (e: any) {
                setError(`Failed to start sensor: ${e.message}`);
                setStatus("Error"); return;
            }

            watchId = navigator.geolocation.watchPosition(
                (pos) => { latestGpsData.current = pos.coords; },
                (err) => { setError(`GPS Error: ${err.message}`); },
                { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
            );

            intervalId = window.setInterval(() => {
                const now = Date.now();
                const gps = latestGpsData.current;
                onData({
                    timestamp: now,
                    xMps2: latestSensorData.current.x,
                    yMps2: latestSensorData.current.y,
                    zMps2: latestSensorData.current.z,
                    speedKmh: gps.speed ? gps.speed * 3.6 : null, // m/s to km/h
                    latitude: gps.latitude ?? null,
                    longitude: gps.longitude ?? null,
                });
                const gpsStatus = gps.latitude ? `GPS Acquired (acc: ${gps.accuracy?.toFixed(1)}m)` : 'Searching for GPS...';
                setStatus(gpsStatus);
            }, 1000 / SAMPLING_FREQUENCY_HZ);
        };

        startRecording();
        
        return () => {
            if (intervalId) clearInterval(intervalId);
            if (watchId) navigator.geolocation.clearWatch(watchId);
            if (sensor) sensor.stop();
            setStatus("Stopped");
        };

    }, [isRecording, onData]);
    
    return { error, status };
};

const useOrientation = (isRecording: boolean, permissionGranted: boolean) => {
    const [orientation, setOrientation] = useState({ alpha: 0, beta: 0, gamma: 0 });
    useEffect(() => {
        if (!isRecording || !permissionGranted) return;
        const handleOrientation = (event: DeviceOrientationEvent) => {
            setOrientation({
                alpha: event.alpha ?? 0, beta: event.beta ?? 0, gamma: event.gamma ?? 0,
            });
        };
        window.addEventListener('deviceorientation', handleOrientation);
        return () => window.removeEventListener('deviceorientation', handleOrientation);
    }, [isRecording, permissionGranted]);
    return orientation;
};


const GyroVisualizer: React.FC<{ orientation: { beta: number; gamma: number } }> = ({ orientation }) => {
    const style = {
        transform: `rotateX(${orientation.beta}deg) rotateY(${orientation.gamma}deg)`,
        transition: 'transform 0.1s linear'
    };
    return (
        <div className="w-full h-48 flex items-center justify-center" style={{ perspective: '1000px' }}>
            <div className="relative w-24 h-44 bg-gray-200 dark:bg-gray-700 border-4 border-gray-300 dark:border-gray-600 rounded-2xl shadow-2xl" style={{ ...style, transformStyle: 'preserve-3d' }} >
                <div className="absolute inset-1 bg-black rounded-lg flex items-center justify-center">
                   <div className="w-2 h-2 rounded-full bg-green-400"></div>
                </div>
                <div className="absolute top-2 left-1/2 -translate-x-1/2 w-8 h-1 bg-gray-800 dark:bg-gray-900 rounded-full"></div>
            </div>
        </div>
    );
};


const RecorderView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
    const [isRecording, setIsRecording] = useState(false);
    const [recordedData, setRecordedData] = useState<RecordedRow[]>([]);
    const [minMaxZ, setMinMaxZ] = useState({ min: 0, max: 0 });
    const [motionPermission, setMotionPermission] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const lastRowRef = useRef<RecordedRow | null>(null);

    const handleData = useCallback((row: RecordedRow) => {
        lastRowRef.current = row;
        setRecordedData(prev => [...prev, row]);
        setMinMaxZ(prev => ({ min: Math.min(prev.min, row.zMps2), max: Math.max(prev.max, row.zMps2), }));
    }, []);
    
    const { error: sensorError, status } = useSensorRecorder(isRecording, handleData);
    const orientation = useOrientation(isRecording, motionPermission);
    const [permissionError, setPermissionError] = useState<string | null>(null);

    const formatTimestamp = (ts: number, part: 'date' | 'time') => {
        const d = new Date(ts);
        const pad = (n: number, width = 2) => String(n).padStart(width, '0');
        if (part === 'date') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
        return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
    };

    const handleSaveToCloud = async () => {
        if (recordedData.length === 0) return;
        const defaultName = `Recording ${new Date().toLocaleString()}`;
        const name = window.prompt("Enter a name for this recording:", defaultName);
        if (name) {
            setIsUploading(true);
            try {
                await uploadRecording(name, recordedData);
                alert("Recording saved successfully!");
                resetRecording();
            } catch (e) {
                alert(`Error saving recording: ${e instanceof Error ? e.message : String(e)}`);
            } finally {
                setIsUploading(false);
            }
        }
    };
    
    const handleDownload = () => {
        if (recordedData.length === 0) return;
        const header = "Title,G-Meter Log\nDate,Time,X m/s2,Y m/s2,Z m/s2,X G,Y G,Z G,GPS KMH,Latitude,Longitude";
        const rows = recordedData.map(r => [
            formatTimestamp(r.timestamp, 'date'), formatTimestamp(r.timestamp, 'time'),
            r.xMps2.toFixed(5), r.yMps2.toFixed(5), r.zMps2.toFixed(5),
            (r.xMps2 / 9.80665).toFixed(5), (r.yMps2 / 9.80665).toFixed(5), (r.zMps2 / 9.80665).toFixed(5),
            r.speedKmh?.toFixed(2) ?? '', r.latitude?.toFixed(6) ?? '', r.longitude?.toFixed(6) ?? '',
        ].join(',')).join('\n');
        
        const csvContent = `${header}\n${rows}`;
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        const fileName = `G-Meter-log-${formatTimestamp(recordedData[0].timestamp, 'date')}.csv`;
        link.setAttribute("download", fileName);
        link.style.visibility = 'hidden'; document.body.appendChild(link);
        link.click(); document.body.removeChild(link);
    };
    
    const resetRecording = () => {
        setRecordedData([]); setIsRecording(false);
        setMinMaxZ({ min: 0, max: 0 }); lastRowRef.current = null;
    };
    
    const resetMinMax = () => {
        if (lastRowRef.current) setMinMaxZ({ min: lastRowRef.current.zMps2, max: lastRowRef.current.zMps2 });
    };

    const requestMotionPermissions = async () => {
        // @ts-ignore
        if (typeof DeviceOrientationEvent.requestPermission !== 'function') {
            setMotionPermission(true); return true;
        }
        try { // @ts-ignore
            const permissionState = await DeviceOrientationEvent.requestPermission();
            if (permissionState === 'granted') {
                setMotionPermission(true); return true;
            } else {
                setPermissionError("Orientation permission was not granted."); return false;
            }
        } catch (err) {
            setPermissionError(`Permission error: ${err instanceof Error ? err.message : 'Unknown'}`); return false;
        }
    };
    
    const toggleRecording = async () => {
        if (!isRecording) { // Starting
            resetMinMax();
            const granted = await requestMotionPermissions();
            if (granted) setIsRecording(true);
        } else { // Stopping
            setIsRecording(false);
        }
    };
    
    const getDuration = () => {
        if (isRecording) {
            const start = recordedData[0]?.timestamp || Date.now();
            return new Date(Date.now() - start).toISOString().substr(14, 5);
        }
        if (recordedData.length > 1) {
            const start = recordedData[0].timestamp;
            const end = recordedData[recordedData.length - 1].timestamp;
            return new Date(end - start).toISOString().substr(14, 5);
        }
        return '00:00';
    };

    const currentData = lastRowRef.current ?? { xMps2: 0, yMps2: 0, zMps2: 0, speedKmh: 0 };
    const error = sensorError || permissionError;

    return (
        <div className="h-full w-full flex flex-col font-sans bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 p-4 select-none overflow-y-auto">
             <header className="flex justify-between items-center flex-shrink-0 mb-4">
                <h1 className="text-2xl font-bold">G-Meter Recorder</h1>
                <div className="flex items-center gap-2">
                    <ThemeToggle />
                    <button onClick={onBack} className="px-4 py-2 bg-gray-600 dark:bg-gray-700 text-white rounded-md hover:bg-gray-500 dark:hover:bg-gray-600 transition-colors">Back to Login</button>
                </div>
            </header>

            {error && <div className="bg-red-500/80 text-white p-3 rounded-lg shadow-lg mb-4 text-center">{error}</div>}

            <main className="flex-grow flex flex-col md:flex-row items-center justify-center text-center gap-8">
                <div className="w-full md:w-1/2 flex flex-col items-center">
                    <GyroVisualizer orientation={orientation} />
                     <div className="mt-4 grid grid-cols-2 gap-3 text-lg w-full max-w-sm">
                        <div className="bg-gray-100 dark:bg-gray-800 p-3 rounded-lg"><div className="text-gray-500 dark:text-gray-400 text-sm">Lateral (X)</div><div className="text-2xl font-mono font-bold">{currentData.xMps2.toFixed(2)}</div></div>
                        <div className="bg-gray-100 dark:bg-gray-800 p-3 rounded-lg"><div className="text-gray-500 dark:text-gray-400 text-sm">Lonitudinal (Y)</div><div className="text-2xl font-mono font-bold">{currentData.yMps2.toFixed(2)}</div></div>
                    </div>
                </div>

                <div className="w-full md:w-1/2 flex flex-col items-center">
                    <div className="w-full max-w-md mb-4 p-4 bg-gray-100/50 dark:bg-gray-800/50 rounded-xl">
                        <div className="text-gray-600 dark:text-gray-400 text-lg">Vertical (Z)</div>
                        <div className="text-7xl sm:text-8xl font-mono font-bold my-1 leading-tight tracking-tighter">{currentData.zMps2.toFixed(2)}</div>
                        <div className="text-2xl text-gray-500 dark:text-gray-400 -mt-2">m/s²</div>
                    </div>
                     <div className="grid grid-cols-2 gap-3 text-lg w-full max-w-sm mb-4">
                        <div className="bg-gray-100 dark:bg-gray-800 p-3 rounded-lg text-green-600 dark:text-green-400"><div className="text-gray-500 dark:text-gray-400 text-sm">Max Z</div><div className="text-2xl font-mono font-bold">{minMaxZ.max.toFixed(2)}</div></div>
                        <div className="bg-gray-100 dark:bg-gray-800 p-3 rounded-lg text-red-600 dark:text-red-400"><div className="text-gray-500 dark:text-gray-400 text-sm">Min Z</div><div className="text-2xl font-mono font-bold">{minMaxZ.min.toFixed(2)}</div></div>
                    </div>
                    {isRecording && <button onClick={resetMinMax} className="mb-4 px-4 py-2 bg-gray-200 dark:bg-gray-700 text-sm rounded-md hover:bg-gray-300 dark:hover:bg-gray-600">Reset Min/Max</button>}
                </div>

            </main>
            
            <footer className="flex-shrink-0 flex flex-col items-center justify-center p-2 space-y-4">
                <div className="grid grid-cols-2 gap-4 text-lg w-full max-w-md">
                    <div className="bg-gray-100 dark:bg-gray-800 p-4 rounded-lg"><div className="text-gray-500 dark:text-gray-400">Speed</div><div className="text-3xl font-mono font-bold">{(currentData.speedKmh ?? 0).toFixed(1)} <span className="text-xl">km/h</span></div></div>
                    <div className="bg-gray-100 dark:bg-gray-800 p-4 rounded-lg"><div className="text-gray-500 dark:text-gray-400">Duration</div><div className="text-3xl font-mono font-bold">{getDuration()}</div></div>
                </div>
                 <div className="text-sm text-gray-500 dark:text-gray-400">{status} | {recordedData.length} data points</div>
                <div className="w-full max-w-md flex flex-col sm:flex-row gap-4">
                    <button onClick={toggleRecording} disabled={!!error || isUploading} className={`flex-grow flex items-center justify-center px-6 py-4 rounded-full shadow-2xl text-white text-xl font-bold transition-all duration-300 ${isRecording ? 'bg-red-600 hover:bg-red-700 animate-pulse' : 'bg-green-600 hover:bg-green-700'} disabled:bg-gray-500`}>
                        {isRecording ? <StopIcon /> : <StartIcon />}
                        <span className="ml-3">{isRecording ? 'Stop Recording' : 'Start Recording'}</span>
                    </button>
                    {!isRecording && recordedData.length > 0 && (
                        <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto mt-2 sm:mt-0">
                             <button onClick={handleSaveToCloud} disabled={isUploading} className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 text-white rounded-lg shadow-lg hover:bg-indigo-500 transition-colors disabled:bg-gray-500">
                                <CloudUploadIcon /> {isUploading ? 'Saving...' : 'Save to Cloud'}
                            </button>
                            <button onClick={handleDownload} className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">Download</button>
                            <button onClick={resetRecording} className="flex-1 px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700">Reset</button>
                        </div>
                    )}
                </div>
            </footer>
        </div>
    );
};


// ====================================================================================
// --- MAIN APP COMPONENT ---
// ====================================================================================
type AppMode = 'login' | 'admin' | 'user' | 'recorder';

const LoginScreen: React.FC<{ onLogin: (mode: AppMode, pass: string) => void }> = ({ onLogin }) => {
    const [password, setPassword] = useState('');
    const [mode, setMode] = useState<AppMode | null>(null);
    const [error, setError] = useState('');
    
    const handleLoginClick = (selectedMode: AppMode) => {
        if (selectedMode === 'admin') {
            setMode('admin');
        } else {
            onLogin(selectedMode, '');
        }
    };
    
    const handlePasswordSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onLogin('admin', password);
        setError('Incorrect password'); // Set error immediately, will be cleared on success
    };

    if (mode === 'admin') {
        return (
            <div className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1e144f] to-[#121425] text-white p-4">
                <div className="absolute top-4 right-4"><ThemeToggle /></div>
                <h1 className="text-4xl font-bold mb-2">Admin Login</h1>
                <p className="text-lg text-gray-300 mb-8">Enter password to continue</p>
                <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4 w-full max-w-xs">
                    <input
                        type="password"
                        value={password}
                        onChange={e => { setPassword(e.target.value); setError(''); }}
                        className="p-3 bg-white/10 border border-white/20 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        placeholder="Password"
                        autoFocus
                    />
                    {error && <p className="text-red-400 text-sm text-center">{error}</p>}
                    <button type="submit" className="p-3 bg-indigo-600 rounded-lg font-semibold hover:bg-indigo-700 transition-colors">Login</button>
                    <button type="button" onClick={() => setMode(null)} className="text-gray-400 hover:text-white transition-colors">Back</button>
                </form>
            </div>
        );
    }
    
    return (
        <div className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1e144f] to-[#121425] text-white p-4">
            <div className="absolute top-4 right-4"><ThemeToggle /></div>
            <div className="text-center mb-12">
                <h1 className="text-5xl font-extrabold mb-2">G-Meter Suite</h1>
                <p className="text-xl text-gray-300">Analysis & Collection</p>
            </div>
            <div className="w-full max-w-sm space-y-4">
                <button onClick={() => handleLoginClick('admin')} className="w-full flex items-center p-6 bg-white/10 backdrop-blur-sm rounded-xl hover:bg-white/20 transition-all duration-200 text-left">
                    <div className="mr-5 text-indigo-300"><AdminIcon /></div>
                    <div><h2 className="text-xl font-bold">Admin Panel</h2><p className="text-gray-300">Analyze & manage data</p></div>
                </button>
                <button onClick={() => handleLoginClick('user')} className="w-full flex items-center p-6 bg-white/10 backdrop-blur-sm rounded-xl hover:bg-white/20 transition-all duration-200 text-left">
                     <div className="mr-5 text-indigo-300"><UserIcon /></div>
                    <div><h2 className="text-xl font-bold">User Mode</h2><p className="text-gray-300">Navigate a saved route</p></div>
                </button>
                 <button onClick={() => handleLoginClick('recorder')} className="w-full flex items-center p-6 bg-white/10 backdrop-blur-sm rounded-xl hover:bg-white/20 transition-all duration-200 text-left">
                     <div className="mr-5 text-indigo-300"><RecordIcon /></div>
                    <div><h2 className="text-xl font-bold">Record Data</h2><p className="text-gray-300">Collect a new trip log</p></div>
                </button>
            </div>
        </div>
    );
};

const AppContent: React.FC = () => {
    const [mode, setMode] = useState<AppMode>('login');
  
    // Initialize user ID on first load
    useEffect(() => {
      webAnalyticsService.getUserId();
    }, []);
  
    // Track page views when mode changes
    useEffect(() => {
      webAnalyticsService.trackPageView(`/${mode}`);
    }, [mode]);
  
    const handleLogin = (selectedMode: AppMode, password?: string) => {
      if (selectedMode === 'admin') {
        if (password === 'password') {
          setMode('admin');
        }
      } else {
        setMode(selectedMode);
      }
    };
    
    const handleLogout = () => {
      setMode('login');
    };
    
    switch (mode) {
      case 'admin':
        return <AdminView onLogout={handleLogout} />;
      case 'user':
        return <UserView onLogout={handleLogout} />;
      case 'recorder':
          return <RecorderView onBack={handleLogout} />;
      case 'login':
      default:
        return <LoginScreen onLogin={handleLogin} />;
    }
}

const App: React.FC = () => {
    return (
        <ThemeProvider>
            <AppContent />
        </ThemeProvider>
    )
}

export default App;
