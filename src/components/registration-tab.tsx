
"use client";

import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Trash2, Users, Settings, Activity, Save, X, TestTube2, UserPlus, CheckCircle2, Search, AlertTriangle, XCircle, Download, Archive, Edit, Globe, Unlock, Lock, Calendar as CalendarIcon, Trophy, Loader2, RefreshCw, Eraser, Filter, ArrowUp, ArrowDown, ClipboardCheck, MessageSquareWarning, Clock } from 'lucide-react';
import type { Swimmer, Team, Event, Heat, AppConfig } from '@/types';
import { EmargementPanel } from '@/components/emargement-panel';
import { SiteFeedbackAdminPanel } from '@/components/site-feedback-admin-panel';
import { ADD_NEW_TEAM_OPTION, ADD_NEW_EVENT_OPTION, GENDERS, GENDERS_I18N, RELAY_GENDERS, RELAY_GENDERS_I18N, STANDARD_EVENTS, genderLabel } from '@/lib/constants';
import { sanitizeTimeInput, timeToSeconds, normalizeEventName, toDatetimeLocalValue } from '@/lib/utils';
import { showCustomAlert } from '@/lib/alerts';
import { OrderEventsModal } from '@/components/order-events-modal';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { ClubMembersPanel } from '@/components/club-members-panel';
import {
    DEFAULT_EVENT_SCHEDULE,
    normalizeHhMm,
} from '@/lib/event-schedule';

type RegistrationTabProps = {
    teams: Team[] | null;
    events: Event[] | null;
    teamNames: string[];
    eventNames: string[];
    relayEvents: string[];
    swimmers: Swimmer[] | null;
    heats: Heat[];
    results?: Record<string, string>;
    activeHeatId?: string | null;
    appConfig?: AppConfig | null;
    handleAddTeam: (name: string) => Promise<any>;
    handleAddEvent: (name: string) => Promise<boolean>;
    handleDeleteTeam: (id: string) => Promise<void>;
    handleDeleteEvent: (id: string) => Promise<void>;
    handleAddSwimmer: (swimmer: Omit<Swimmer, 'id'| 'status'>) => Promise<boolean>;
    handleUpdateSwimmer: (id: string, data: Partial<Swimmer>) => Promise<void>;
    handleUpdateSwimmersTeam: (swimmerIds: string[], newTeam: string) => Promise<void>;
    handleRegisterAndCreateRelayHeat: (relayInfo: { event: string; team: string; gender: 'M' | 'F' | 'X' }, newEventName: string, newTeamName: string) => Promise<void>;
    handleDeleteSwimmer: (id: string) => Promise<void>;
    handleDeleteMultipleSwimmers: (ids: string[]) => Promise<void>;
    onGenerateHeats: (eventOrder: Event[], lanesPerHeat: number) => void;
    clearHeats: () => Promise<void>;
    clearSwimmers: () => Promise<void>;
    handleSeedSwimmers: () => Promise<void>;
    findSwimmerByName: (firstName: string, lastName: string) => Promise<Swimmer | null>;
    handleExportAllData: () => void;
    handleArchiveAndReset: () => Promise<void>;
    handleToggleRegistration: (isOpen: boolean) => void;
    handleUpdateOpeningDate: (date: string) => void;
    handleUpdateEventDate: (date: string) => void;
    handleUpdateEditionNumber: (editionNumber: number) => void;
    handleUpdateSeasonLabel: (seasonLabel: string) => void;
    handleUpdateEventSchedule: (schedule: {
        arrivalRecommendedTime: string;
        arrivalLatestTime: string;
        eventEndTime: string;
    }) => void;
    handlePurgeTestProfiles: () => Promise<void>;
    handleWipeFictitiousAlices: () => Promise<void>;
    handleSyncProfilesFromArchives: () => Promise<void>;
    handleCanonicalizeEvents: () => Promise<void>;
};

type EntryTimes = { [eventName: string]: string };
type TimeErrors = { [eventName: string]: string };

type GestionSectionId = 'platform' | 'structure' | 'inscriptions' | 'inscrits' | 'emargement' | 'feedback' | 'actions';

const GESTION_SECTIONS: { id: GestionSectionId; label: string; description: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'platform', label: 'Plateforme', description: 'Inscriptions, dates, horaires', icon: Globe },
    { id: 'structure', label: 'Structure', description: 'Équipes et épreuves', icon: Settings },
    { id: 'inscriptions', label: 'Inscriptions', description: 'Individuel et relais', icon: UserPlus },
    { id: 'inscrits', label: 'Inscrits', description: 'Liste et édition', icon: Users },
    { id: 'emargement', label: 'Émargement', description: 'Présences et QR code', icon: ClipboardCheck },
    { id: 'feedback', label: 'Retours', description: 'Idées et problèmes signalés', icon: MessageSquareWarning },
    { id: 'actions', label: 'Actions', description: 'Séries, archives, tests', icon: Download },
];

const SectionNumber = ({ n }: { n: number }) => (
    <div className="w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold text-sm mr-2">
        {n}
    </div>
);

export function RegistrationTab({
    teams, events, swimmers, heats, results, activeHeatId, teamNames, eventNames, relayEvents, appConfig, handleAddTeam, handleAddEvent, handleDeleteTeam,
    handleDeleteEvent, handleAddSwimmer, handleUpdateSwimmer, handleUpdateSwimmersTeam, handleRegisterAndCreateRelayHeat, handleDeleteSwimmer, handleDeleteMultipleSwimmers, onGenerateHeats, clearHeats, clearSwimmers, handleSeedSwimmers, findSwimmerByName, handleExportAllData, handleArchiveAndReset, handleToggleRegistration, handleUpdateOpeningDate, handleUpdateEventDate, handleUpdateEditionNumber, handleUpdateSeasonLabel, handleUpdateEventSchedule, handlePurgeTestProfiles, handleWipeFictitiousAlices, handleSyncProfilesFromArchives, handleCanonicalizeEvents
}: RegistrationTabProps) {

    const [newSwimmer, setNewSwimmer] = useState({ firstName: '', lastName: '', team: '', gender: 'M' as 'M' | 'F', category: 'Étudiant' });
    const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
    const [entryTimes, setEntryTimes] = useState<EntryTimes>({});
    const [newTeamMode, setNewTeamMode] = useState(false);
    const [newTeamName, setNewTeamName] = useState('');
    const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [foundProfileBestTimes, setFoundProfileBestTimes] = useState<Record<string, string>>({});

    const [newRelay, setNewRelay] = useState<{event: string, team: string, gender: 'M' | 'F' | 'X'}>({ event: '', team: '', gender: 'M' });
    const [newRelayTeamMode, setNewRelayTeamMode] = useState(false);
    const [newRelayTeamName, setNewRelayTeamName] = useState('');
    const [newRelayEventMode, setNewRelayEventMode] = useState(false);
    const [newRelayEventName, setNewRelayEventName] = useState('');

    const [editingSwimmers, setEditingSwimmers] = useState<Record<string, Partial<Swimmer>>>({});
    const [searchTerm, setSearchTerm] = useState('');
    const [filterEvent, setFilterEvent] = useState('All');
    const [filterGender, setFilterGender] = useState('All');
    const [filterCategory, setFilterCategory] = useState('All');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc' | null>(null);
    
    const [selectedSwimmerIds, setSelectedSwimmerIds] = useState<string[]>([]);
    const [bulkTeam, setBulkTeam] = useState('');

    const [tempOpeningDate, setTempOpeningDate] = useState('');
    const [tempEventDate, setTempEventDate] = useState('');
    const [tempEditionNumber, setTempEditionNumber] = useState('2');
    const [tempSeasonLabel, setTempSeasonLabel] = useState('2025 / 2026');
    const [tempArrivalRecommended, setTempArrivalRecommended] = useState(
        DEFAULT_EVENT_SCHEDULE.arrivalRecommendedTime
    );
    const [tempArrivalLatest, setTempArrivalLatest] = useState(
        DEFAULT_EVENT_SCHEDULE.arrivalLatestTime
    );
    const [tempEventEnd, setTempEventEnd] = useState(DEFAULT_EVENT_SCHEDULE.eventEndTime);
    const [isSavingOpening, setIsSavingOpening] = useState(false);
    const [isSavingEvent, setIsSavingEvent] = useState(false);
    const [isSavingEdition, setIsSavingEdition] = useState(false);
    const [isSavingSeason, setIsSavingSeason] = useState(false);
    const [isSavingSchedule, setIsSavingSchedule] = useState(false);
    const [gestionSection, setGestionSection] = useState<GestionSectionId>('platform');

    useEffect(() => {
        if (appConfig?.registrationOpeningDate) setTempOpeningDate(toDatetimeLocalValue(appConfig.registrationOpeningDate));
        if (appConfig?.eventDate) setTempEventDate(toDatetimeLocalValue(appConfig.eventDate));
        setTempEditionNumber(String(appConfig?.editionNumber ?? 2));
        setTempSeasonLabel(appConfig?.seasonLabel?.trim() || '2025 / 2026');
        setTempArrivalRecommended(
            normalizeHhMm(appConfig?.arrivalRecommendedTime) ||
                DEFAULT_EVENT_SCHEDULE.arrivalRecommendedTime
        );
        setTempArrivalLatest(
            normalizeHhMm(appConfig?.arrivalLatestTime) ||
                DEFAULT_EVENT_SCHEDULE.arrivalLatestTime
        );
        setTempEventEnd(
            normalizeHhMm(appConfig?.eventEndTime) || DEFAULT_EVENT_SCHEDULE.eventEndTime
        );
    }, [appConfig]);

    const safeEvents = events || [];
    const safeSwimmers = swimmers || [];
    const safeTeams = teams || [];

    const timeErrors = useMemo<TimeErrors>(() => {
        const errors: TimeErrors = {};
        for (const eventName of selectedEvents) {
            const time = entryTimes[eventName];
            if (time) {
                const timeInSeconds = timeToSeconds(time);
                if (eventName.includes('25m') && timeInSeconds < 9) {
                    errors[eventName] = "Trop rapide (< 9s)";
                }
                if (eventName.includes('50m') && timeInSeconds < 20) {
                    errors[eventName] = "Trop rapide (< 20s)";
                }

                // VALIDATION SPORTIVE : Comparaison avec record trouvé
                const normE = normalizeEventName(eventName);
                const bestKey = Object.keys(foundProfileBestTimes).find(k => normalizeEventName(k) === normE);
                const recordStr = bestKey ? foundProfileBestTimes[bestKey] : null;
                if (recordStr && recordStr !== 'AT') {
                    if (timeInSeconds < timeToSeconds(recordStr)) {
                        errors[eventName] = `Interdit: > Record (${recordStr})`;
                    }
                }
            }
        }
        return errors;
    }, [selectedEvents, entryTimes, foundProfileBestTimes]);

    const filteredSwimmers = useMemo(() => {
        if (!safeSwimmers) return [];
        
        let result = safeSwimmers.filter(swimmer => {
            const lowercasedFilter = searchTerm.toLowerCase();
            const matchesSearch = !searchTerm || (
                swimmer.name.toLowerCase().includes(lowercasedFilter) ||
                swimmer.team.toLowerCase().includes(lowercasedFilter) ||
                swimmer.event.toLowerCase().includes(lowercasedFilter)
            );
            
            const matchesEvent = filterEvent === 'All' || swimmer.event === filterEvent;
            const matchesGender = filterGender === 'All' || swimmer.gender === filterGender;
            const matchesCategory = filterCategory === 'All' || swimmer.category === filterCategory;
            
            return matchesSearch && matchesEvent && matchesGender && matchesCategory;
        });

        // Application du tri par Temps d'engagement
        if (sortDirection) {
            result.sort((a, b) => {
                const timeA = timeToSeconds(a.entryTime);
                const timeB = timeToSeconds(b.entryTime);
                return sortDirection === 'asc' ? timeA - timeB : timeB - timeA;
            });
        }
        
        return result;
    }, [safeSwimmers, searchTerm, filterEvent, filterGender, filterCategory, sortDirection]);
    
    useEffect(() => {
        setSelectedSwimmerIds([]);
    }, [searchTerm, filterEvent, filterGender, filterCategory]);

    const handleSelectAll = (checked: boolean) => {
        if (checked) {
            setSelectedSwimmerIds(filteredSwimmers.map(s => s.id));
        } else {
            setSelectedSwimmerIds([]);
        }
    };
    
    const handleSelectOne = (id: string, checked: boolean) => {
        if (checked) {
            setSelectedSwimmerIds(prev => [...prev, id]);
        } else {
            setSelectedSwimmerIds(prev => prev.filter(swimmerId => swimmerId !== id));
        }
    };

    const handleBulkDelete = () => {
        handleDeleteMultipleSwimmers(selectedSwimmerIds);
        setSelectedSwimmerIds([]);
    };
    
    const handleBulkTeamChange = () => {
        if (!bulkTeam) {
            showCustomAlert("Veuillez sélectionner une nouvelle équipe.", "warning");
            return;
        }
        handleUpdateSwimmersTeam(selectedSwimmerIds, bulkTeam);
        setSelectedSwimmerIds([]);
        setBulkTeam('');
    };


    const handleSwimmerChange = (id: string, field: keyof Swimmer, value: string) => {
        setEditingSwimmers(prev => ({
            ...prev,
            [id]: {
                ...prev[id],
                [field]: value
            }
        }));
    };

    const handleSaveSwimmer = (id: string) => {
        const dataToUpdate = editingSwimmers[id];
        if (dataToUpdate) {
            // Validation sportive lors de la modification directe dans le tableau
            const swimmer = safeSwimmers.find(s => s.id === id);
            if (swimmer && dataToUpdate.entryTime) {
                const normE = normalizeEventName(swimmer.event);
                const recordStr = swimmer.bestTimes ? (Object.keys(swimmer.bestTimes).find(k => normalizeEventName(k) === normE) ? swimmer.bestTimes[Object.keys(swimmer.bestTimes).find(k => normalizeEventName(k) === normE)!] : null) : null;
                if (recordStr && recordStr !== 'AT' && timeToSeconds(dataToUpdate.entryTime) < timeToSeconds(recordStr)) {
                    showCustomAlert(`Impossible : Temps meilleur que le record (${recordStr})`, "error");
                    return;
                }
            }

            handleUpdateSwimmer(id, dataToUpdate);
            const newEditing = { ...editingSwimmers };
            delete newEditing[id];
            setEditingSwimmers(newEditing);
        }
    };


    const handleSubmitSwimmer = async (e: React.FormEvent) => {
        e.preventDefault();
        
        if (Object.keys(timeErrors).length > 0) {
            showCustomAlert("Veuillez corriger les erreurs (records non respectés).", "warning");
            return;
        }
        
        setIsSubmitting(true);
        
        if (selectedEvents.length === 0) {
            showCustomAlert("Veuillez sélectionner au moins une épreuve.", "warning");
            setIsSubmitting(false);
            return;
        }

        let teamToSubmit = newSwimmer.team;
        if (newSwimmer.team === ADD_NEW_TEAM_OPTION) {
             const result = await handleAddTeam(newTeamName);
             if (result.success) {
                 teamToSubmit = result.name;
                 setNewTeamName('');
                 setNewTeamMode(false);
             } else {
                 showCustomAlert("La nouvelle équipe n'a pas pu être créée.", "error");
                 setIsSubmitting(false);
                 return;
             }
        }
        
        if (!teamToSubmit || teamToSubmit === 'none') {
            teamToSubmit = 'Indépendant';
        }

        const fullName = `${(newSwimmer.lastName || '').toUpperCase()} ${newSwimmer.firstName || ''}`;

        const registrationPromises = selectedEvents.map(event => {
            const swimmerDataForEvent = {
                ...newSwimmer,
                name: fullName,
                team: teamToSubmit,
                event: event,
                entryTime: entryTimes[event] || ''
            };
            return handleAddSwimmer(swimmerDataForEvent);
        });

        try {
            const results = await Promise.all(registrationPromises);
            const allSuccess = results.every(res => res);

            if (allSuccess) {
                showCustomAlert(`Inscription validée pour ${fullName}.`, 'success');
                setNewSwimmer(prev => ({ ...prev, firstName: '', lastName: '' }));
                setSelectedEvents([]);
                setEntryTimes({});
                setFoundProfileBestTimes({});
            } else {
                 showCustomAlert(`Certaines inscriptions ont échoué.`, "error");
            }
        } catch (error) {
            console.error("Swimmer registration error:", error);
            showCustomAlert("Erreur critique.", "error");
        } finally {
            setIsSubmitting(false);
        }
    };
    
    const onTeamSelectChange = (value: string) => {
        if (value === ADD_NEW_TEAM_OPTION) {
            setNewTeamMode(true);
            setNewTeamName('');
            setNewSwimmer({ ...newSwimmer, team: value });
        } else {
            setNewTeamMode(false);
            setNewSwimmer({ ...newSwimmer, team: value });
        }
    };
    
    const handleAddNewTeam = async () => {
        const input = document.getElementById('add-team-input') as HTMLInputElement;
        if (input && input.value) {
            const result = await handleAddTeam(input.value)
            if (result.success) {
                 input.value = '';
            }
        }
    };

    const handleAddNewEvent = async () => {
        const input = document.getElementById('add-event-input') as HTMLInputElement;
        if (input && input.value && await handleAddEvent(input.value)) {
            input.value = '';
        }
    };

    const handleGenerateHeats = (eventOrder: Event[], lanesPerHeat: number) => {
        onGenerateHeats(eventOrder, lanesPerHeat);
        setIsOrderModalOpen(false);
    }
    
    const handleEventToggle = (eventName: string) => {
        setSelectedEvents(prev => {
            const newEvents = prev.includes(eventName)
                ? prev.filter(e => e !== eventName)
                : [...prev, eventName];
            
            if (!newEvents.includes(eventName)) {
                setEntryTimes(currentTimes => {
                    const newTimes = {...currentTimes};
                    delete newTimes[eventName];
                    return newTimes;
                });
            }
            return newEvents;
        });
    };

    const handleTimeChange = (eventName: string, time: string) => {
        setEntryTimes(prev => ({...prev, [eventName]: sanitizeTimeInput(time)}));
    };

    const handleFindSwimmer = async () => {
        if (!(newSwimmer.lastName || '').trim() || !(newSwimmer.firstName || '').trim()) {
            showCustomAlert("Veuillez remplir le Nom et le Prénom.", "warning");
            return;
        }
        const foundSwimmer = await findSwimmerByName(newSwimmer.firstName, newSwimmer.lastName);
        if (foundSwimmer) {
            setNewSwimmer({
                firstName: foundSwimmer.firstName || '',
                lastName: foundSwimmer.lastName || '',
                team: foundSwimmer.team || '',
                gender: (foundSwimmer.gender as 'M' | 'F') || 'M',
                category: foundSwimmer.category || 'Étudiant',
            });
            if (foundSwimmer.bestTimes) {
                setFoundProfileBestTimes(foundSwimmer.bestTimes);
                // Pré-remplissage des temps d'engagement avec les records actuels (valeurs de base)
                setEntryTimes(foundSwimmer.bestTimes);
            }
            showCustomAlert(`Nageur trouvé : ${foundSwimmer.lastName} ${foundSwimmer.firstName}.`, "success");
        } else {
            setFoundProfileBestTimes({});
            showCustomAlert("Aucun nageur trouvé.", "warning");
        }
    };

    const isStep1Complete = (newSwimmer.lastName || '').trim() !== '' && (newSwimmer.firstName || '').trim() !== '' && !!newSwimmer.gender && !!newSwimmer.category;
    const isStep2Complete = !!newSwimmer.team;
    const areTimesValid = Object.keys(timeErrors).length === 0;
    const isStep3Complete = selectedEvents.length > 0 && areTimesValid;

    const handleRegisterRelay = async () => {
        if ((!newRelay.event || newRelay.event === ADD_NEW_EVENT_OPTION) && !newRelayEventName.trim()) {
            showCustomAlert("Sélectionnez une épreuve de relais.", "warning");
            return;
        }
        if ((!newRelay.team || newRelay.team === ADD_NEW_TEAM_OPTION) && !newRelayTeamName.trim()) {
            showCustomAlert("Sélectionnez une équipe.", "warning");
            return;
        }
        await handleRegisterAndCreateRelayHeat(newRelay, newRelayEventName, newRelayTeamName);
        setNewRelay({ event: '', team: '', gender: 'M' });
        setNewRelayEventName('');
        setNewRelayEventMode(false);
        setNewRelayTeamName('');
        setNewRelayTeamMode(false);
    };
    
    const onRelayTeamSelectChange = (value: string) => {
        if (value === ADD_NEW_TEAM_OPTION) {
            setNewRelayTeamMode(true);
            setNewRelayTeamName('');
        } else {
            setNewRelayTeamMode(false);
        }
        setNewRelay(p => ({...p, team: value}));
    };

    const onRelayEventSelectChange = (value: string) => {
        if (value === ADD_NEW_EVENT_OPTION) {
            setNewRelayEventMode(true);
            setNewRelayEventName('');
        } else {
            setNewRelayEventMode(false);
        }
        setNewRelay(p => ({...p, event: value}));
    };

    const onSaveOpeningDate = async () => {
        if (!tempOpeningDate) return;
        setIsSavingOpening(true);
        try {
            handleUpdateOpeningDate(new Date(tempOpeningDate).toISOString());
        } catch (error) {
            console.error("Error updating registration opening date:", error);
            showCustomAlert("Erreur lors de l'enregistrement de la date d'ouverture.", "error");
        } finally {
            setIsSavingOpening(false);
        }
    };

    const onSaveEventDate = async () => {
        if (!tempEventDate) return;
        setIsSavingEvent(true);
        try {
            handleUpdateEventDate(new Date(tempEventDate).toISOString());
        } catch (error) {
            console.error("Error updating event date:", error);
            showCustomAlert("Erreur lors de l'enregistrement de la date de l'événement.", "error");
        } finally {
            setIsSavingEvent(false);
        }
    };

    const onSaveEditionNumber = async () => {
        const n = parseInt(tempEditionNumber, 10);
        if (!Number.isFinite(n) || n < 1) {
            showCustomAlert("Numéro d'édition invalide (entier ≥ 1).", "error");
            return;
        }
        setIsSavingEdition(true);
        try {
            handleUpdateEditionNumber(n);
            showCustomAlert(`Édition n°${n} enregistrée.`, "success");
        } catch (error) {
            console.error("Error updating edition number:", error);
            showCustomAlert("Erreur lors de l'enregistrement du numéro d'édition.", "error");
        } finally {
            setIsSavingEdition(false);
        }
    };

    const onSaveSeasonLabel = async () => {
        const trimmed = tempSeasonLabel.trim();
        if (!trimmed) {
            showCustomAlert("Indiquez une saison (ex: 2025 / 2026).", "error");
            return;
        }
        setIsSavingSeason(true);
        try {
            handleUpdateSeasonLabel(trimmed);
            showCustomAlert(`Saison « ${trimmed} » enregistrée.`, "success");
        } catch (error) {
            console.error("Error updating season label:", error);
            showCustomAlert("Erreur lors de l'enregistrement de la saison.", "error");
        } finally {
            setIsSavingSeason(false);
        }
    };

    const onSaveEventSchedule = async () => {
        const arrivalRecommendedTime = normalizeHhMm(tempArrivalRecommended);
        const arrivalLatestTime = normalizeHhMm(tempArrivalLatest);
        const eventEndTime = normalizeHhMm(tempEventEnd);
        if (!arrivalRecommendedTime || !arrivalLatestTime || !eventEndTime) {
            showCustomAlert('Horaires invalides (format HH:mm).', 'error');
            return;
        }
        setIsSavingSchedule(true);
        try {
            handleUpdateEventSchedule({
                arrivalRecommendedTime,
                arrivalLatestTime,
                eventEndTime,
            });
            showCustomAlert('Horaires publics enregistrés.', 'success');
        } catch (error) {
            console.error('Error updating event schedule:', error);
            showCustomAlert("Erreur lors de l'enregistrement des horaires.", 'error');
        } finally {
            setIsSavingSchedule(false);
        }
    };

    const handleToggleSort = () => {
        setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    };


    return (
        <div className="space-y-6">
            <OrderEventsModal 
                isOpen={isOrderModalOpen}
                onClose={() => setIsOrderModalOpen(false)}
                events={safeEvents}
                onGenerate={handleGenerateHeats}
            />

            <div className="sticky top-[148px] md:top-[120px] z-30 -mx-1 px-1 py-2 bg-gray-50/95 backdrop-blur-sm border-b border-slate-200">
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {GESTION_SECTIONS.map((section) => {
                        const isActive = gestionSection === section.id;
                        const Icon = section.icon;
                        return (
                            <button
                                key={section.id}
                                type="button"
                                onClick={() => setGestionSection(section.id)}
                                className={`px-3.5 py-2 rounded-2xl text-left whitespace-nowrap transition-all active:scale-95 border ${
                                    isActive
                                        ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                                <span className="flex items-center gap-2 text-xs md:text-sm font-black uppercase tracking-tight">
                                    <Icon className="w-4 h-4 shrink-0" />
                                    {section.label}
                                </span>
                                <span className={`block text-[10px] mt-0.5 font-medium ${isActive ? 'text-white/70' : 'text-slate-400'}`}>
                                    {section.description}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {gestionSection === 'platform' && (
            <Card className="bg-white border-slate-200 shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                <CardHeader className="bg-slate-50 border-b p-4">
                    <CardTitle className="text-lg font-black flex items-center gap-2 text-slate-800 uppercase tracking-tight">
                        <Globe className="w-5 h-5 text-blue-600" />
                        Paramètres de la Plateforme
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                        <ClubMembersPanel />
                        <div className="flex items-center space-x-4 rounded-xl bg-yellow-50 border border-yellow-200 p-4 shadow-sm h-full">
                            <Switch
                                id="reg-toggle"
                                checked={appConfig?.isRegistrationOpen ?? false}
                                onCheckedChange={handleToggleRegistration}
                            />
                            <div>
                                <Label htmlFor="reg-toggle" className="font-bold text-yellow-800 flex items-center gap-2 text-sm">
                                    {(appConfig?.isRegistrationOpen) ? <Unlock className="w-4 h-4"/> : <Lock className="w-4 h-4"/>}
                                    Forçage Manuel Inscriptions
                                </Label>
                                <p className="text-[10px] text-yellow-700 uppercase font-black">
                                    Statut: {(appConfig?.isRegistrationOpen) ? "OUVERT" : "FERMÉ (AUTO)"}
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3 rounded-xl bg-blue-50 border border-blue-200 p-4 shadow-sm h-full">
                            <Label className="text-[10px] font-black text-blue-800 uppercase flex items-center gap-2 tracking-widest">
                                <CalendarIcon className="w-3 h-3" /> Ouverture Automatique
                            </Label>
                            <div className="flex gap-2">
                                <Input 
                                    type="datetime-local" 
                                    className="h-9 bg-white border-blue-200 text-sm"
                                    value={tempOpeningDate}
                                    onChange={(e) => setTempOpeningDate(e.target.value)}
                                />
                                <Button size="sm" onClick={onSaveOpeningDate} disabled={isSavingOpening} className="bg-blue-600 hover:bg-blue-700 h-9 shrink-0">
                                    {isSavingOpening ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                </Button>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 shadow-sm h-full">
                            <Label className="text-[10px] font-black text-emerald-800 uppercase flex items-center gap-2 tracking-widest">
                                <Trophy className="w-3 h-3" /> Date de la Compétition
                            </Label>
                            <div className="flex gap-2">
                                <Input 
                                    type="datetime-local" 
                                    className="h-9 bg-white border-emerald-200 text-sm"
                                    value={tempEventDate}
                                    onChange={(e) => setTempEventDate(e.target.value)}
                                />
                                <Button size="sm" onClick={onSaveEventDate} disabled={isSavingEvent} className="bg-emerald-600 hover:bg-emerald-700 h-9 shrink-0">
                                    {isSavingEvent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                </Button>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3 rounded-xl bg-violet-50 border border-violet-200 p-4 shadow-sm h-full">
                            <Label className="text-[10px] font-black text-violet-800 uppercase flex items-center gap-2 tracking-widest">
                                <Trophy className="w-3 h-3" /> Numéro d&apos;édition (accueil)
                            </Label>
                            <div className="flex gap-2">
                                <Input
                                    type="number"
                                    min={1}
                                    step={1}
                                    className="h-9 bg-white border-violet-200 text-sm"
                                    value={tempEditionNumber}
                                    onChange={(e) => setTempEditionNumber(e.target.value)}
                                    aria-label="Numéro d'édition"
                                />
                                <Button size="sm" onClick={onSaveEditionNumber} disabled={isSavingEdition} className="bg-violet-600 hover:bg-violet-700 h-9 shrink-0">
                                    {isSavingEdition ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                </Button>
                            </div>
                            <p className="text-[10px] text-violet-700 font-bold">
                                Affiche « SOIREE DES SPRINTS n°{tempEditionNumber || '…'} »
                            </p>
                        </div>

                        <div className="flex flex-col gap-3 rounded-xl bg-sky-50 border border-sky-200 p-4 shadow-sm h-full md:col-span-2 xl:col-span-2">
                            <Label className="text-[10px] font-black text-sky-800 uppercase flex items-center gap-2 tracking-widest">
                                <CalendarIcon className="w-3 h-3" /> Saison (accueil)
                            </Label>
                            <div className="flex gap-2">
                                <Input
                                    type="text"
                                    className="h-9 bg-white border-sky-200 text-sm"
                                    value={tempSeasonLabel}
                                    onChange={(e) => setTempSeasonLabel(e.target.value)}
                                    placeholder="2025 / 2026"
                                    aria-label="Libellé de saison"
                                />
                                <Button size="sm" onClick={onSaveSeasonLabel} disabled={isSavingSeason} className="bg-sky-600 hover:bg-sky-700 h-9 shrink-0">
                                    {isSavingSeason ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                </Button>
                            </div>
                            <p className="text-[10px] text-sky-700 font-bold">
                                Affiche « SAISON {tempSeasonLabel || '…'} »
                            </p>
                        </div>

                        <div className="flex flex-col gap-4 rounded-xl bg-amber-50 border border-amber-200 p-4 shadow-sm md:col-span-2 xl:col-span-3">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                <Label className="text-[10px] font-black text-amber-900 uppercase flex items-center gap-2 tracking-widest">
                                    <Clock className="w-3 h-3" /> Horaires publics (accueil)
                                </Label>
                                <Button
                                    size="sm"
                                    onClick={onSaveEventSchedule}
                                    disabled={isSavingSchedule}
                                    className="bg-amber-600 hover:bg-amber-700 h-9 shrink-0"
                                >
                                    {isSavingSchedule ? (
                                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                                    ) : (
                                        <Save className="w-4 h-4 mr-2" />
                                    )}
                                    Enregistrer les horaires
                                </Button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="arrival-recommended"
                                        className="text-[10px] font-bold text-amber-800 uppercase"
                                    >
                                        Arrivée conseillée
                                    </Label>
                                    <Input
                                        id="arrival-recommended"
                                        type="time"
                                        className="h-10 bg-white border-amber-200 text-sm"
                                        value={tempArrivalRecommended}
                                        onChange={(e) => setTempArrivalRecommended(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="arrival-latest"
                                        className="text-[10px] font-bold text-amber-800 uppercase"
                                    >
                                        Dernière arrivée acceptée
                                    </Label>
                                    <Input
                                        id="arrival-latest"
                                        type="time"
                                        className="h-10 bg-white border-amber-200 text-sm"
                                        value={tempArrivalLatest}
                                        onChange={(e) => setTempArrivalLatest(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="event-end"
                                        className="text-[10px] font-bold text-amber-800 uppercase"
                                    >
                                        Fin de l&apos;événement
                                    </Label>
                                    <Input
                                        id="event-end"
                                        type="time"
                                        className="h-10 bg-white border-amber-200 text-sm"
                                        value={tempEventEnd}
                                        onChange={(e) => setTempEventEnd(e.target.value)}
                                    />
                                </div>
                            </div>
                            <p className="text-[10px] text-amber-800 font-bold">
                                Affiche sur l&apos;accueil « {tempArrivalRecommended || '…'} → {tempEventEnd || '…'} »
                                avec la note d&apos;arrivée (conseillée / dernière acceptée).
                            </p>
                        </div>
                    </div>
                </CardContent>
            </Card>
            )}

            {gestionSection === 'structure' && (
            <div className="bg-white p-4 md:p-6 rounded-xl shadow-sm border animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold flex items-center gap-2 text-slate-700"><Settings className="w-5 h-5" /> Configuration Structurelle</h3>
                </div>
                <div className="grid md:grid-cols-2 gap-8 border-t pt-4">
                    <div>
                        <h4 className="font-black mb-4 text-sm uppercase text-slate-500 flex items-center gap-2">
                            <Users className="w-4 h-4" /> Liste des Équipes
                        </h4>
                        <div className="flex gap-2 mb-4">
                            <Input id="add-team-input" className="h-9 text-sm" placeholder="Ajouter une équipe..." onKeyDown={(e) => e.key === 'Enter' && handleAddNewTeam()}/>
                            <Button onClick={handleAddNewTeam} size="sm" className="bg-blue-600 hover:bg-blue-700 h-9"><Plus className="w-4 h-4" /></Button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200 max-h-64 overflow-y-auto">
                            {safeTeams.map(t => (
                                <span key={t.id} className="text-[10px] font-bold bg-white border shadow-sm px-2 py-1 rounded-md flex items-center gap-2 group hover:border-red-200 transition-colors">
                                    {t.name} 
                                    <X className="w-3 h-3 cursor-pointer text-slate-300 group-hover:text-red-500" onClick={() => handleDeleteTeam(t.id)} />
                                </span>
                            ))}
                            {safeTeams.length === 0 && <p className="text-xs text-slate-400 italic p-4 text-center w-full">Aucune équipe configurée.</p>}
                        </div>
                    </div>
                    
                    <div>
                        <h4 className="font-black mb-4 text-sm uppercase text-slate-500 flex items-center gap-2">
                            <Activity className="w-4 h-4" /> Programme des Épreuves
                        </h4>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                            {STANDARD_EVENTS.map(stdName => {
                                const existing = safeEvents.find(e => e.name.toLowerCase() === stdName.toLowerCase());
                                const isChecked = !!existing;
                                return (
                                    <div key={stdName} className={`flex items-center space-x-3 p-2 rounded-lg border shadow-sm transition-all ${isChecked ? 'bg-blue-50 border-blue-200' : 'bg-white border-slate-100 hover:border-blue-100'}`}>
                                        <Checkbox 
                                            id={`chk-${stdName}`} 
                                            checked={isChecked}
                                            onCheckedChange={async (checked) => {
                                                if (checked) {
                                                    await handleAddEvent(stdName);
                                                } else if (existing) {
                                                    await handleDeleteEvent(existing.id);
                                                }
                                            }}
                                        />
                                        <Label htmlFor={`chk-${stdName}`} className={`text-xs font-black cursor-pointer flex-grow py-1 ${isChecked ? 'text-blue-900' : 'text-slate-600'}`}>{stdName}</Label>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="mt-6 pt-4 border-t border-dashed border-slate-200">
                            <h5 className="text-[10px] font-black uppercase text-slate-400 mb-3 tracking-widest">Épreuves Spéciales & Relais</h5>
                            <div className="flex flex-wrap gap-1.5 mb-4">
                                {safeEvents.filter(e => !STANDARD_EVENTS.some(std => std.toLowerCase() === e.name.toLowerCase())).map(e => (
                                    <span key={e.id} className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-100 shadow-sm px-2 py-1 rounded-md flex items-center gap-2 group">
                                        {e.name} 
                                        <X className="w-3 h-3 cursor-pointer text-emerald-300 group-hover:text-red-500" onClick={() => handleDeleteEvent(e.id)} />
                                    </span>
                                ))}
                            </div>
                            <div className="flex gap-2">
                                <Input id="add-event-input" className="h-9 text-sm" placeholder="Nom épreuve (ex: Relais)..." onKeyDown={(e) => e.key === 'Enter' && handleAddNewEvent()}/>
                                <Button onClick={handleAddNewEvent} size="sm" variant="outline" className="h-9 border-slate-200"><Plus className="w-4 h-4 mr-1" /> Ajouter</Button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            )}

            {gestionSection === 'inscriptions' && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <Card className="bg-white p-6 shadow-sm border-slate-200">
                <CardHeader className="p-0 mb-4">
                    <CardTitle className="text-xl flex items-center gap-2 text-slate-800">
                        <UserPlus className="w-6 h-6 text-blue-600" />
                        Inscription Manuelle (Individuel)
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    <form onSubmit={handleSubmitSwimmer} className="space-y-6">
                        
                        <Card className={`bg-slate-50 border rounded-lg p-4 transition-all ${isStep1Complete ? 'border-green-300 bg-green-50/50' : 'border-slate-200'}`}>
                            <CardHeader className="p-0 mb-4">
                                <CardTitle className="text-lg flex items-center text-slate-700">
                                    <SectionNumber n={1} /> Informations Nageur
                                    {isStep1Complete && <CheckCircle2 className="w-5 h-5 text-green-600 ml-2" />}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-0">
                                <div className="grid md:grid-cols-2 gap-6">
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="swimmer-lastName" className="uppercase text-[10px] text-slate-500">Nom</Label>
                                            <Input id="swimmer-lastName" required placeholder="NOM" value={newSwimmer.lastName} onChange={e => setNewSwimmer({...newSwimmer, lastName: e.target.value.toUpperCase()})} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="swimmer-firstName" className="uppercase text-[10px] text-slate-500">Prénom</Label>
                                            <Input id="swimmer-firstName" required placeholder="Prénom" value={newSwimmer.firstName} onChange={e => setNewSwimmer({...newSwimmer, firstName: e.target.value})} />
                                        </div>
                                         <div className="col-span-2 mt-2">
                                            <Button type="button" onClick={handleFindSwimmer} variant="outline" className="w-full">
                                                <Search className="w-4 h-4 mr-2" />
                                                Rechercher Profil
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Catégorie</Label>
                                            <RadioGroup value={newSwimmer.gender} onValueChange={(value: 'M' | 'F') => setNewSwimmer({...newSwimmer, gender: value})} className="flex gap-4 items-center bg-white p-2 rounded-lg border h-10">
                                                {GENDERS.map(g => (
                                                    <div key={g} className="flex items-center space-x-2">
                                                        <RadioGroupItem value={g} id={`gender-manual-${g}`} />
                                                        <Label htmlFor={`gender-manual-${g}`} className="cursor-pointer">{GENDERS_I18N.find(gi => gi.value === g)?.label}</Label>
                                                    </div>
                                                ))}
                                            </RadioGroup>
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Catégorie</Label>
                                            <RadioGroup value={newSwimmer.category} onValueChange={(value) => setNewSwimmer({...newSwimmer, category: value})} className="flex gap-2 items-center bg-white p-2 rounded-lg border h-10">
                                                <div className="flex items-center space-x-2">
                                                    <RadioGroupItem value="Étudiant" id="cat-manual-etudiant" />
                                                    <Label htmlFor="cat-manual-etudiant" className="cursor-pointer">Étudiant</Label>
                                                </div>
                                                <div className="flex items-center space-x-2">
                                                    <RadioGroupItem value="Personnel" id="cat-manual-personnel" />
                                                    <Label htmlFor="cat-manual-personnel" className="cursor-pointer">Personnel</Label>
                                                </div>
                                            </RadioGroup>
                                        </div>
                                    </div>
                                </div>
                           </CardContent>
                        </Card>
                         <Card className={`bg-slate-50 border rounded-lg p-4 transition-all ${isStep2Complete ? 'border-green-300 bg-green-50/50' : 'border-slate-200'}`}>
                             <CardHeader className="p-0 mb-4">
                                <CardTitle className="text-lg flex items-center text-slate-700">
                                    <SectionNumber n={2} /> Équipe
                                    {isStep2Complete && <CheckCircle2 className="w-5 h-5 text-green-600 ml-2" />}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-0">
                                <div className="grid md:grid-cols-2 gap-6 items-start">
                                    <div>
                                        <Label>Choisir une équipe</Label>
                                        <Select onValueChange={onTeamSelectChange} value={newSwimmer.team}>
                                          <SelectTrigger className="h-10 bg-white">
                                              <SelectValue placeholder="Choisir ou créer..." />
                                          </SelectTrigger>
                                          <SelectContent>
                                              <SelectItem value="none">-- Sans équipe / Indépendant --</SelectItem>
                                              {teamNames && teamNames.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                                              <SelectItem value={ADD_NEW_TEAM_OPTION} className="font-bold text-blue-600">... ou créer une nouvelle équipe</SelectItem>
                                          </SelectContent>
                                        </Select>
                                    </div>
                                     {newTeamMode && (
                                        <div className="animate-in fade-in duration-300">
                                            <Label>Nom de la nouvelle équipe</Label>
                                            <Input
                                                autoFocus
                                                placeholder="Nom de l'équipe..."
                                                value={newTeamName}
                                                onChange={e => setNewTeamName(e.target.value)}
                                            />
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                         </Card>

                        
                        <Card className={`border rounded-lg p-4 transition-all bg-slate-50 ${isStep3Complete ? 'border-green-300 bg-green-50/50' : areTimesValid ? 'border-slate-200' : 'border-red-300 bg-red-50/50'}`}>
                            <CardHeader className="p-0 mb-4">
                                <CardTitle className="text-lg flex items-center text-slate-700">
                                    <SectionNumber n={3} /> Épreuves Individuelles
                                    {isStep3Complete && <CheckCircle2 className="w-5 h-5 text-green-600 ml-2" />}
                                    {!areTimesValid && <XCircle className="w-5 h-5 text-red-600 ml-2" />}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-0">
                                <div className="space-y-3">
                                    {eventNames.map(e => {
                                      const error = timeErrors[e];
                                      return (
                                        <div key={e}>
                                            <div className="flex items-center gap-4">
                                                <label className="flex items-center gap-2 cursor-pointer text-sm w-48">
                                                    <Checkbox id={`event-manual-${e}`} checked={selectedEvents.includes(e)} onCheckedChange={() => handleEventToggle(e)} />
                                                    {e}
                                                </label>
                                                {selectedEvents.includes(e) && (
                                                    <Input
                                                        placeholder="Temps (ex: 58.32)"
                                                        className={`h-8 font-mono text-sm max-w-40 bg-white ${error ? 'border-red-500 ring-red-500' : ''}`}
                                                        value={entryTimes[e] || ''}
                                                        onChange={(evt) => handleTimeChange(e, evt.target.value)}
                                                    />
                                                )}
                                            </div>
                                            {error && (
                                                <p className="text-red-600 text-xs mt-1 ml-[14.5rem] flex items-center gap-1 font-bold">
                                                    <AlertTriangle className="w-3 h-3" />
                                                    {error}
                                                </p>
                                            )}
                                        </div>
                                      )
                                    })}
                                    {eventNames.length === 0 && <p className="text-sm text-slate-400 italic">Aucune épreuve individuelle.</p>}
                                </div>
                            </CardContent>
                        </Card>
                        
                        <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-bold flex items-center justify-center gap-2 text-base" disabled={isSubmitting || !isStep1Complete || selectedEvents.length === 0 || !areTimesValid}>
                            <Save className="w-5 h-5" /> 
                            {isSubmitting ? "Inscription en cours..." : "Enregistrer l'inscription"}
                        </Button>
                    </form>
                </CardContent>
            </Card>

            <Card className="bg-white p-6 shadow-sm border-slate-200">
                <CardHeader className="p-0 mb-4">
                    <CardTitle className="text-xl flex items-center gap-2 text-slate-800">
                        <Users className="w-6 h-6 text-green-600" />
                        Inscription Relais
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="grid md:grid-cols-3 gap-4 items-start">
                        <div className="space-y-2">
                            <Label>Épreuve de Relais</Label>
                            <Select value={newRelay.event} onValueChange={onRelayEventSelectChange}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Choisir l'épreuve..."/>
                                </SelectTrigger>
                                <SelectContent>
                                    {relayEvents.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                                    {relayEvents.length === 0 && <SelectItem value="none" disabled>Aucune épreuve de relais.</SelectItem>}
                                    <SelectItem value={ADD_NEW_EVENT_OPTION} className="font-bold text-blue-600">... ou créer une nouvelle épreuve</SelectItem>
                                </SelectContent>
                            </Select>
                             {newRelayEventMode && (
                                <div className="animate-in fade-in duration-300">
                                    <Input
                                        autoFocus
                                        placeholder="Nom de l'épreuve de relais..."
                                        value={newRelayEventName}
                                        onChange={e => setNewRelayEventName(e.target.value)}
                                    />
                                </div>
                            )}
                        </div>
                        <div className="space-y-2">
                            <Label>Équipe</Label>
                            <Select value={newRelay.team} onValueChange={onRelayTeamSelectChange}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Choisir l'équipe..."/>
                                </SelectTrigger>
                                <SelectContent>
                                    {teamNames.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                                    <SelectItem value={ADD_NEW_TEAM_OPTION} className="font-bold text-blue-600">... ou créer une nouvelle équipe</SelectItem>
                                </SelectContent>
                            </Select>
                             {newRelayTeamMode && (
                                <div className="animate-in fade-in duration-300">
                                    <Input
                                        autoFocus
                                        placeholder="Nom de l'équipe..."
                                        value={newRelayTeamName}
                                        onChange={e => setNewRelayTeamName(e.target.value)}
                                    />
                                </div>
                            )}
                        </div>
                         <div>
                            <Label>Catégorie</Label>
                            <RadioGroup value={newRelay.gender} onValueChange={(value: 'M' | 'F' | 'X') => setNewRelay(p => ({...p, gender: value}))} className="flex gap-4 items-center bg-white p-2 rounded-lg border h-10">
                                {RELAY_GENDERS.map(g => (
                                    <div key={g} className="flex items-center space-x-2">
                                        <RadioGroupItem value={g} id={`gender-relay-${g}`} />
                                        <Label htmlFor={`gender-relay-${g}`} className="cursor-pointer">{RELAY_GENDERS_I18N.find(gi => gi.value === g)?.label}</Label>
                                    </div>
                                ))}
                            </RadioGroup>
                        </div>
                    </div>
                     <Button onClick={handleRegisterRelay} className="w-full mt-4 bg-green-600 hover:bg-green-700" disabled={!newRelay.event || !newRelay.team}>
                        Inscrire le Relais et Créer sa Série
                    </Button>
                </CardContent>
            </Card>
            </div>
            )}

            {gestionSection === 'actions' && (
             <div className="bg-white rounded-xl shadow-sm border overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="p-4 bg-slate-50 border-b flex justify-between items-center flex-wrap gap-4">
                    <h3 className="font-bold text-slate-700 flex items-center gap-2"><Download className="w-5 h-5"/> Actions & Sauvegardes</h3>
                    <div className="flex items-center gap-2 flex-wrap">
                        <Button onClick={handleSyncProfilesFromArchives} variant="outline" size="sm" className="bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100">
                            <RefreshCw className="w-4 h-4 mr-2" /> Synchroniser les Profils
                        </Button>
                        <Button onClick={handleCanonicalizeEvents} variant="outline" size="sm" className="bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100">
                            <RefreshCw className="w-4 h-4 mr-2" /> Unifier les épreuves
                        </Button>
                        <Button onClick={handleSeedSwimmers} variant="outline" size="sm">
                            <TestTube2 className="w-4 h-4 mr-2" /> Ajouter 30 Nageurs (Test)
                        </Button>
                        
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button variant="outline" size="sm" className="text-orange-600 border-orange-200 hover:bg-orange-50"><Eraser className="w-4 h-4 mr-2" /> Purger les Tests</Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                <AlertDialogTitle>Purger les profils de test ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Efface tous les profils marqués « Test » ainsi que les fictifs connus
                                    (JONES ALICE, SMITH ALICE) : profil, performances, inscriptions,
                                    séries, émargement et traces en archives. Les nageurs réels sont
                                    conservés.
                                </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction onClick={handlePurgeTestProfiles} className="bg-orange-600 hover:bg-orange-700">Confirmer la Purge</AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>

                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button variant="outline" size="sm" className="text-red-700 border-red-200 hover:bg-red-50">
                                    <Trash2 className="w-4 h-4 mr-2" /> Effacer JONES / SMITH ALICE
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                <AlertDialogTitle>Supprimer les nageurs fictifs ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Suppression complète de <strong>JONES ALICE</strong> et{' '}
                                    <strong>SMITH ALICE</strong> (données de test sans compétition) :
                                    profil, records, inscriptions et archives liées. Action irréversible.
                                </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction onClick={handleWipeFictitiousAlices} className="bg-red-600 hover:bg-red-700">
                                    Effacer les deux fictifs
                                </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>

                         <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button variant="destructive" size="sm"><Trash2 className="w-4 h-4 mr-2" /> Vider les Inscrits</Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                <AlertDialogTitle>Vider la liste des inscrits ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Cette action est irréversible. Toutes les inscriptions de nageurs seront supprimées.
                                    Les séries et résultats seront également effacés. Voulez-vous vraiment continuer ?
                                </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction onClick={clearSwimmers} className="bg-red-600 hover:bg-red-700">Confirmer et Vider</AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>

                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button variant="destructive" size="sm" className="bg-orange-500 hover:bg-orange-600 text-white"><Trash2 className="w-4 h-4 mr-2" /> Vider les Séries</Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                <AlertDialogTitle>Vider les séries et résultats ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Cette action est irréversible. Toutes les séries et tous les temps enregistrés seront supprimés, mais les nageurs resteront inscrits.
                                    Voulez-vous vraiment continuer ?
                                </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction onClick={clearHeats} className="bg-orange-600 hover:bg-orange-700">Confirmer et Vider les Séries</AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>

                        <Button onClick={() => setIsOrderModalOpen(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white" size="sm"><Activity className="w-4 h-4 mr-2" /> Générer Séries</Button>
                        <Button onClick={handleExportAllData} className="bg-slate-700 hover:bg-slate-800 text-white" size="sm"><Download className="w-4 h-4 mr-2" /> Archive Complète (JSON)</Button>
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button className="bg-purple-600 hover:bg-purple-700 text-white" size="sm"><Archive className="w-4 h-4 mr-2" /> Archiver & Réinitialiser</Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                <AlertDialogTitle>Archiver et Réinitialiser la Compétition ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Cette action va d'abord sauvegarder un snapshot complet de la compétition actuelle (inscrits, séries, résultats, etc.) dans les archives, puis effacera toutes ces données pour préparer la prochaine compétition. Cette action est irréversible.
                                </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction onClick={handleArchiveAndReset} className="bg-purple-600 hover:bg-purple-700">Confirmer et Archiver</AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                    </div>
                </div>
            </div>
            )}

            {gestionSection === 'emargement' && (
                <EmargementPanel
                    swimmers={swimmers}
                    heats={heats || []}
                    results={results || {}}
                    activeHeatId={activeHeatId ?? null}
                    appConfig={appConfig}
                />
            )}

            {gestionSection === 'feedback' && <SiteFeedbackAdminPanel />}

            {gestionSection === 'inscrits' && (
            <div className="bg-white rounded-xl shadow-sm border overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="p-4 bg-slate-50 border-b flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <h3 className="font-bold text-slate-700 flex items-center gap-2"><Users className="w-5 h-5"/> Inscrits ({filteredSwimmers.length})</h3>
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <Input 
                                type="text"
                                placeholder="Rechercher nom..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-9 w-40 md:w-48 h-9 text-xs"
                            />
                        </div>
                        <Select value={filterEvent} onValueChange={setFilterEvent}>
                            <SelectTrigger className="w-32 md:w-40 h-9 text-[10px] bg-white">
                                <Filter className="w-3 h-3 mr-1 text-slate-400" />
                                <SelectValue placeholder="Épreuve" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All">Toutes épreuves</SelectItem>
                                {eventNames.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <Select value={filterGender} onValueChange={setFilterGender}>
                            <SelectTrigger className="w-24 h-9 text-[10px] bg-white">
                                <SelectValue placeholder="Catégorie" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All">Toutes catégories</SelectItem>
                                <SelectItem value="M">Messieurs</SelectItem>
                                <SelectItem value="F">Dames</SelectItem>
                                <SelectItem value="X">Mixtes</SelectItem>
                            </SelectContent>
                        </Select>
                        <Select value={filterCategory} onValueChange={setFilterCategory}>
                            <SelectTrigger className="w-32 h-9 text-[10px] bg-white">
                                <SelectValue placeholder="Catégorie" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All">Toutes catégories</SelectItem>
                                <SelectItem value="Étudiant">Étudiant</SelectItem>
                                <SelectItem value="Personnel">Personnel</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {selectedSwimmerIds.length > 0 && (
                    <div className="p-3 bg-blue-50 border-b flex justify-between items-center animate-in fade-in duration-300">
                        <span className="text-sm font-medium text-blue-800">{selectedSwimmerIds.length} nageur(s) sélectionné(s)</span>
                        <div className="flex items-center gap-2">
                             <Select onValueChange={setBulkTeam} value={bulkTeam}>
                                <SelectTrigger className="h-8 w-48 text-xs bg-white">
                                    <SelectValue placeholder="Changer d'équipe..." />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Indépendant">Indépendant</SelectItem>
                                    {teamNames.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <Button size="sm" onClick={handleBulkTeamChange} disabled={!bulkTeam}>Appliquer</Button>
                            
                            <AlertDialog>
                                <AlertDialogTrigger asChild>
                                    <Button variant="destructive" size="sm"><Trash2 className="w-4 h-4 mr-2" /> Supprimer</Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                    <AlertDialogHeader>
                                        <AlertDialogTitle>Supprimer {selectedSwimmerIds.length} inscription(s) ?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                            Cette action est irréversible.
                                        </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel>Annuler</AlertDialogCancel>
                                        <AlertDialogAction onClick={handleBulkDelete} className="bg-red-600 hover:bg-red-700">Confirmer la suppression</AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        </div>
                    </div>
                )}

                <div className="max-h-[70vh] overflow-y-auto">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                            <tr>
                                <th className="p-3 font-medium w-12 text-center">
                                     <Checkbox
                                        checked={selectedSwimmerIds.length === filteredSwimmers.length && filteredSwimmers.length > 0}
                                        onCheckedChange={(checked) => handleSelectAll(Boolean(checked))}
                                        aria-label="Select all"
                                    />
                                </th>
                                <th className="p-3 font-medium text-left w-48">Nom</th>
                                <th className="p-3 font-medium text-center w-24">Catégorie</th>
                                <th className="p-3 font-medium text-left">Épreuve</th>
                                <th className="p-3 font-medium text-left">Équipe</th>
                                <th className="p-3 font-medium text-left w-40">Catégorie</th>
                                <th 
                                    className="p-3 font-medium text-right w-32 cursor-pointer hover:bg-slate-200 transition-colors select-none"
                                    onClick={handleToggleSort}
                                >
                                    <div className="flex items-center justify-end gap-1">
                                        Temps Eng.
                                        <span className="w-4 flex items-center">
                                            {sortDirection === 'asc' && <ArrowUp className="w-3 h-3 text-blue-600" />}
                                            {sortDirection === 'desc' && <ArrowDown className="w-3 h-3 text-blue-600" />}
                                        </span>
                                    </div>
                                </th>
                                <th className="p-3 font-medium text-center w-24">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {filteredSwimmers && filteredSwimmers.map(s => {
                                const isEditing = !!editingSwimmers[s.id];
                                const currentData = isEditing ? { ...s, ...editingSwimmers[s.id] } : s;

                                return (
                                    <tr key={s.id} className={`hover:bg-slate-50 ${isEditing ? 'bg-blue-50' : ''} ${selectedSwimmerIds.includes(s.id) ? 'bg-blue-100' : ''}`}>
                                        <td className="p-2 text-center">
                                            <Checkbox
                                                checked={selectedSwimmerIds.includes(s.id)}
                                                onCheckedChange={(checked) => handleSelectOne(s.id, Boolean(checked))}
                                                aria-label={`Select ${s.name}`}
                                            />
                                        </td>
                                        <td className="p-2 font-medium">{s.name}</td>
                                        <td className="p-2 text-center text-slate-600">{genderLabel(s.gender)}</td>
                                        <td className="p-2 text-slate-600">{s.event}</td>
                                        <td className="p-2 text-slate-500">
                                            {isEditing ? (
                                                <Select value={currentData.team} onValueChange={value => handleSwimmerChange(s.id, 'team', value)}>
                                                    <SelectTrigger className="h-8 text-xs">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="Indépendant">Indépendant</SelectItem>
                                                        {teamNames.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            ) : (
                                                s.team
                                            )}
                                        </td>
                                        <td className="p-2 text-slate-600">
                                             {isEditing ? (
                                                <Select value={currentData.category} onValueChange={value => handleSwimmerChange(s.id, 'category', value)}>
                                                    <SelectTrigger className="h-8 text-xs">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="Étudiant">Étudiant</SelectItem>
                                                        <SelectItem value="Personnel">Personnel</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            ) : (
                                                s.category
                                            )}
                                        </td>
                                        <td className="p-2 font-mono text-right w-24">
                                            {isEditing ? (
                                                 <Input 
                                                    type="text"
                                                    value={currentData.entryTime}
                                                    onChange={e => handleSwimmerChange(s.id, 'entryTime', sanitizeTimeInput(e.target.value))}
                                                    className="h-8 text-xs text-right"
                                                 />
                                            ) : (
                                                s.entryTime || 'AT'
                                            )}
                                        </td>
                                        <td className="p-2 text-center">
                                            <div className="flex gap-1 justify-center">
                                                {isEditing ? (
                                                    <Button size="icon" className="h-7 w-7 bg-green-500 hover:bg-green-600" onClick={() => handleSaveSwimmer(s.id)}>
                                                        <Save className="w-4 h-4" />
                                                    </Button>
                                                ) : (
                                                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingSwimmers(prev => ({ ...prev, [s.id]: {} }))}>
                                                        <Edit className="w-4 h-4" />
                                                    </Button>
                                                )}
                                                <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500 hover:bg-red-100 hover:text-red-600" onClick={() => handleDeleteSwimmer(s.id)}>
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            {(!filteredSwimmers || filteredSwimmers.length === 0) && <tr><td colSpan={8} className="p-4 text-center text-slate-400 italic">
                                {searchTerm || filterEvent !== 'All' || filterGender !== 'All' || filterCategory !== 'All' ? "Aucun nageur ne correspond aux filtres." : "Aucun inscrit."}
                            </td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>
            )}
        </div>
    );
}
