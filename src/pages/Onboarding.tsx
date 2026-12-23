import { EmojiTextarea } from '@/components/chat/EmojiTextField';
import { useBusinessRegistrationAccess } from '@/hooks/useBusinessRegistrationAccess';
import { createSignupOnboarding, recoverSignupOnboarding, resumeOnboardingStep } from '@/lib/signup-onboarding';
import { legalLabel } from '@/i18n/legal-labels';
import { onboardingImage } from '@/components/auth/onboarding-images';
import { EntryLanguageSelector } from '@/components/auth/EntryLanguageSelector';
import { PasswordRequirementList } from '@/components/auth/PasswordRequirementList';
import { businessDates } from '@/lib/business-dates';
import { businessCopy } from '@/lib/business-entry';
import { trustedCopy } from '@/features/trusted-invites/copy';
import {afrolocReturn} from '@/features/locaccess/return-path';
import { ResidenceForm } from '@/components/residence/ResidenceForm';
import { submitResidence, validResidencePlan, type ResidencePlan } from '@/lib/residence';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Camera,
  User,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Users,
  MessageCircle,
  Phone,
  Heart,
  Calendar,
   MapPin,
   RefreshCw,
   Check,
   Eye,
   EyeOff,
   Loader2,
   Mail,
   Lock,
   AtSign,
   X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { captureReferralCode, getReferralCode, clearReferralCode } from '@/lib/referral';
import { supabase } from '@/integrations/supabase/client';
import type { TablesUpdate } from '@/integrations/supabase/types';
import { toast } from 'sonner';
import YamilookLogo from '@/components/brand/YamilookLogo';
import { triggerCelebrationConfetti } from '@/lib/confetti';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { Link } from 'react-router-dom';
import { loadOnboardingDraft, saveOnboardingDraft, clearOnboardingDraft } from '@/lib/onboarding-draft';

 // Import onboarding illustrations
 import welcomeBandaImg from '@/assets/onboarding/welcome-banda.jpg';
 import bandaCommunityImg from '@/assets/onboarding/banda-community.jpg';
 import profilePhotoImg from '@/assets/onboarding/profile-photo.jpg';
 import locationPinImg from '@/assets/onboarding/location-pin.jpg';
 import birthdayCakeImg from '@/assets/onboarding/birthday-cake.jpg';
 import bioStoryImg from '@/assets/onboarding/bio-story.jpg';
 import genderIdentityImg from '@/assets/onboarding/gender-identity.jpg';
 import tourChatImg from '@/assets/onboarding/tour-chat.jpg';
 import tourCallsImg from '@/assets/onboarding/tour-calls.jpg';
 import tourGroupsImg from '@/assets/onboarding/tour-groups.jpg';
 import tourStoriesImg from '@/assets/onboarding/tour-stories.jpg';

function reservationNotice(language: string, deadline: string) {
  const lang = language.split('-')[0];
  const time = new Date(deadline).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  const messages: Record<string, string> = {
    pt: `A tua vaga está reservada até às ${time}. Se o prazo terminar, volta a abrir o convite.`,
    en: `Your spot is reserved until ${time}. If it expires, reopen the invitation.`,
    fr: `Ta place est réservée jusqu’à ${time}. Si le délai expire, rouvre l’invitation.`,
    ar: `مكانك محجوز حتى ${time}. إذا انتهت المهلة، افتح الدعوة مجددًا.`,
    am: `ቦታዎ እስከ ${time} ድረስ ተይዟል። ጊዜው ካለፈ ግብዣውን እንደገና ይክፈቱ።`,
    sw: `Nafasi yako imehifadhiwa hadi ${time}. Muda ukiisha, fungua mwaliko tena.`,
    ln: `Esika na yo ebatelami tii na ${time}. Soki ntango esili, fungolá lisusu libyangi.`,
    yo: `A ti fi àyè rẹ pamọ́ títí di ${time}. Bí àkókò bá parí, tún ìkésíni náà ṣí.`,
    sn: `Nzvimbo yako yakachengetwa kusvika ${time}. Kana nguva yapera, vhura kokero zvakare.`,
    zu: `Indawo yakho igodliwe kuze kube ngu-${time}. Uma isikhathi siphela, vula isimemo futhi.`,
  };
  return messages[lang] ?? messages.pt;
}

const steps = ['gender', 'birthday', 'banda', 'welcome', 'avatar', 'bio', 'tour', 'register'].map(id => ({ id }));

// Tour slides with African cultural context and illustrations
const tourSlides = [
  {
    icon: MessageCircle,
    image: tourChatImg,
    bgColor: 'from-sankofa/20 to-sankofa-glow/10',
  },
  {
    icon: Phone,
    image: tourCallsImg,
    bgColor: 'from-ubuntu/20 to-ubuntu-glow/10',
  },
  {
    icon: Users,
    image: tourGroupsImg,
    bgColor: 'from-djembe/20 to-djembe-glow/10',
  },
  {
    icon: Sparkles,
    image: tourStoriesImg,
    bgColor: 'from-primary/20 to-primary/10',
  },
];

export default function Onboarding() {
  const { user, profile, loading: authLoading, updateProfile, signUp, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const returnToCommunity = afrolocReturn(search);
  const { t, i18n } = useTranslation();

  const access = useBusinessRegistrationAccess(returnToCommunity === '/meus-negocios?abrir=1');
  const registeringOwner = access.data && returnToCommunity === '/meus-negocios?abrir=1';
  const imageLanguage = i18n.resolvedLanguage || i18n.language;

  // Track whether the user just completed onboarding in this session
  const justCompletedRef = useRef(false);

  useEffect(() => { captureReferralCode(); }, []);

  // Only the explicit completion action may finish onboarding.
  useEffect(() => {
    if (user && profile?.onboarding_completed && !justCompletedRef.current) {
      navigate(returnToCommunity || '/profile', { replace: true });
    }
  }, [user, profile?.onboarding_completed, navigate, returnToCommunity]);

  // If user is already authenticated (e.g. came back), skip to appropriate step
  const isAuthenticated = !!user;

  const localizedTourSlides = useMemo(() => tourSlides.map((slide, index) => ({
    ...slide,
    image: onboardingImage(imageLanguage, ['chat', 'calls', 'groups', 'stories'][index], slide.image),
    title: t(['onboardingFlow.tourChat', 'onboardingFlow.tourCalls', 'onboardingFlow.tourGroups', 'onboardingFlow.tourStories'][index]),
    description: t(['onboardingFlow.tourChatHint', 'onboardingFlow.tourCallsHint', 'onboardingFlow.tourGroupsHint', 'onboardingFlow.tourStoriesHint'][index]),
  })), [t, imageLanguage]);

  const [currentStep, setCurrentStep] = useState(0);
  const [tourSlide, setTourSlide] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [bio, setBio] = useState('');
  const [firstPost, setFirstPost] = useState('');
  const [postPrivacy, setPostPrivacy] = useState<'contacts' | 'everyone' | 'only_me'>('contacts');
  const [selectedGender, setSelectedGender] = useState<'male' | 'female' | 'other' | null>(null);
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('AO');
  const [selectedCity, setSelectedCity] = useState('');
  const [selectedNeighborhood, setSelectedNeighborhood] = useState('');

  // Registration fields
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accessCode, setAccessCode] = useState(() => {
    captureReferralCode();
    return getReferralCode() || '';
  });
  const holdKey = 'yamilook-hold-' + accessCode.trim().toUpperCase();
  const deadline = sessionStorage.getItem(holdKey+'-until');
  const [showPassword, setShowPassword] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [customNeighborhood, setCustomNeighborhood] = useState('');
  const [residencePlan, setResidencePlan] = useState<ResidencePlan>({method:'later'});

  const [draftReady, setDraftReady] = useState(false);
  const [draftSaved, setDraftSaved] = useState<boolean | null>(null);
  const [resumedDraft, setResumedDraft] = useState(false);
  const restoredIdentity = useRef<string | null>(null);
  const skipDraftSave = useRef(false);
  const draftIdentity = user?.email?.trim().toLowerCase() || 'guest';

  useEffect(() => {
    if (authLoading || restoredIdentity.current === draftIdentity) return;
    restoredIdentity.current = draftIdentity;
    skipDraftSave.current = true;
    captureReferralCode();
    const invite = getReferralCode() || '';
    const localDraft = loadOnboardingDraft(user ? { email: user.email } : { inviteCode: invite || undefined });
    const remoteDraft = user && !profile?.onboarding_completed
      ? recoverSignupOnboarding(user.user_metadata?.onboarding_draft, user.email) : null;
    const draft = localDraft && (!remoteDraft || localDraft.savedAt >= remoteDraft.savedAt) ? localDraft : remoteDraft;
    const birthday = profile?.birthday?.split('-');
    const useDraftBirthday = draft && (draft.birthDay && draft.birthMonth && draft.birthYear || !birthday);
    setCurrentStep(user ? resumeOnboardingStep(draft, profile) : draft?.currentStep ?? 0);
    setDisplayName(draft?.displayName ?? profile?.display_name ?? '');
    setUsername(draft?.username ?? profile?.username?.trim() ?? '');
    setEmail(user?.email ?? draft?.email ?? '');
    setPassword('');
    setAccessCode(new URLSearchParams(search).get('ref') || draft?.inviteCode || invite);
    setSelectedGender(draft?.gender ?? profile?.gender ?? null);
    setBirthDay(useDraftBirthday ? draft.birthDay : birthday?.[2] ?? '');
    setBirthMonth(useDraftBirthday ? draft.birthMonth : birthday?.[1] ?? '');
    setBirthYear(useDraftBirthday ? draft.birthYear : birthday?.[0] ?? '');
    setSelectedCountry(draft?.country ?? profile?.country_code ?? 'AO');
    setSelectedCity(draft?.city || profile?.city || '');
    setSelectedNeighborhood(draft?.neighborhood || profile?.neighborhood || '');
    setCustomNeighborhood(draft?.customNeighborhood ?? '');
    setBio(draft?.bio ?? profile?.bio ?? '');
    setUsernameAvailable(null);
    setAvatarFile(null);
    setAvatarUrl(profile?.avatar_url ?? null);
    setResidencePlan({method:draft?.residenceMethod || 'later',administrative:draft?.administrative});
    setResumedDraft(!!draft);
    setDraftSaved(draft ? true : null);
    setDraftReady(true);
  }, [authLoading, draftIdentity, user, profile]);

  useEffect(() => {
    if (!draftReady || authLoading || justCompletedRef.current || profile?.onboarding_completed) return;
    if (skipDraftSave.current) { skipDraftSave.current = false; return; }
    setDraftSaved(saveOnboardingDraft({
      currentStep, displayName, username, email: user?.email || email, inviteCode: accessCode,
      gender: selectedGender, birthDay, birthMonth, birthYear, country: selectedCountry,
      city: selectedCity, neighborhood: selectedNeighborhood, customNeighborhood, bio, residenceMethod: residencePlan.method, administrative:residencePlan.administrative,
    }, user?.email));
  }, [draftReady, authLoading, currentStep, displayName, username, email, accessCode,
      selectedGender, birthDay, birthMonth, birthYear, selectedCountry, selectedCity,
      selectedNeighborhood, customNeighborhood, bio, residencePlan.method, residencePlan.administrative, user?.email, profile?.onboarding_completed]);

  const handleGenderSelect = (gender: 'male' | 'female' | 'other') => {
    setSelectedGender(gender);
    nextStep();
  };

  const handleBirthdaySave = () => {
    nextStep();
  };

  // Generate year options (13-100 years old)
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 88 }, (_, i) => currentYear - 13 - i);
  function clearInvalidDay(year: string, month: string) {
    if (year && month && Number(birthDay) > new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()) {
      setBirthDay('');
    }
  }
  const daysInMonth = birthYear && birthMonth
    ? new Date(Date.UTC(Number(birthYear), Number(birthMonth), 0)).getUTCDate()
    : 31;
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const validBirthday = years.includes(Number(birthYear)) &&
    Number(birthMonth) >= 1 && Number(birthMonth) <= 12 && days.includes(Number(birthDay));
  const months = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: new Intl.DateTimeFormat(i18n.resolvedLanguage || i18n.language, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, index, 1))),
  }));

  // Get personalized greeting based on gender
  const getGreeting = () => t('entry.title');

  // Store avatar file locally (upload after registration)
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast.error(t('onboardingFlow.photoFormat'));
      return;
    }

    setAvatarFile(file);
    // Create local preview URL
    const previewUrl = URL.createObjectURL(file);
    setAvatarUrl(previewUrl);
    toast.success(t("onboardingFlow.photoSelected"));
  };

  const handleBioSave = () => {
    nextStep();
  };

  const nextStep = () => {
    if (currentStep < steps.length - 1) {
      if (isAuthenticated && currentStep === 2) {
        setCurrentStep(7);
      } else if (isAuthenticated && currentStep === 0 && birthDay && birthMonth && birthYear) {
        setCurrentStep(2);
      } else {
        setCurrentStep(currentStep + 1);
      }
    }
  };

  const prevStep = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  // Check username availability
  const checkUsernameAvailability = async (usernameVal: string) => {
    if (usernameVal.length < 3) {
      setUsernameAvailable(null);
      return;
    }
    setIsCheckingUsername(true);
    const { data } = await supabase
      .from('public_profiles')
      .select('username')
      .eq('username', usernameVal.toLowerCase())
      .single();
    setUsernameAvailable(!data);
    setIsCheckingUsername(false);
  };

  // Password validation
  const passwordRequirements = [
    { met: /.{8,}/.test(password), label: t("auth.minCharacters") },
    { met: /[A-Z]/.test(password), label: t("auth.uppercase") },
    { met: /[a-z]/.test(password), label: t("auth.lowercase") },
    { met: /[0-9]/.test(password), label: t("auth.number") },
  ];

  const isPasswordValid = passwordRequirements.every(req => req.met);
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const isRegisterFormValid = displayName.length >= 2 && username.length >= 3 && isEmailValid && isPasswordValid && usernameAvailable !== false;

  // Final registration: create account + save all onboarding data
  const handleRegister = async () => {
    if (isRegistering || (!isAuthenticated && !isRegisterFormValid)) return;
    if (isAuthenticated && (!avatarUrl || !firstPost.trim())) {
      toast.error(t('onboardingFlow.setupRequired'));
      return;
    }
    if (!selectedGender || !birthDay || !birthMonth || !birthYear || !selectedCity ||
        !selectedNeighborhood || (selectedNeighborhood === '__other__' && !customNeighborhood.trim())) {
      toast.error(t("onboardingFlow.missing"));
      return;
    }

    if (!validResidencePlan(residencePlan)) { toast.error(t("onboardingFlow.addressRequired")); setCurrentStep(2); return; }

    let userId = user?.id;
    const ticket = deadline && sessionStorage.getItem(holdKey);
    const code = ticket ? 'HOLD:' + ticket : accessCode.trim().toUpperCase();
    if (!isAuthenticated && !code) {
      toast.error(t("onboardingFlow.inviteHint"));
      return;
    }
    setIsRegistering(true);
    try {
      if (!userId) {
        const { data: validation, error: validationError } = await supabase.rpc('validate_mvp_access_code', { p_code: code });
        const result = validation as { valid?: boolean; error?: string } | null;
        if (validationError || !result?.valid) {
          toast.error(result?.error || t('onboardingFlow.invalidInvite'));
          return;
        }
        const { error } = await signUp(email, password, {
          display_name: displayName,
          username: username.toLowerCase(),
          access_code: code,
          onboarding_draft: createSignupOnboarding({
            currentStep, displayName, username, email, inviteCode: accessCode,
            gender: selectedGender, birthDay, birthMonth, birthYear, country: selectedCountry,
            city: selectedCity, neighborhood: selectedNeighborhood, customNeighborhood, bio,
            residenceMethod: residencePlan.method, administrative: residencePlan.administrative,
          }),
        });

        if (error) {
          toast.error(t('publicAuth.retry'));
          setIsRegistering(false);
          return;
        }

        sessionStorage.removeItem(holdKey);
        sessionStorage.removeItem(holdKey+'-until');
        clearReferralCode();

        // Wait for auth state to settle — poll for session up to 5 seconds
        let session: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session'] = null;
        for (let attempt = 0; attempt < 10; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 500));
          const { data } = await supabase.auth.getSession();
          if (data.session?.user) {
            session = data.session;
            break;
          }
        }

        if (!session?.user) {
          toast.success(t("onboardingFlow.confirmEmail"));
          setIsRegistering(false);
          navigate(`/login${search}`);
          return;
        }

        userId = session.user.id;
      }

      // A new session must review and explicitly publish the first post.
      // Email-confirmation returns also reach this authenticated finish screen.
      if (!isAuthenticated) { await refreshProfile(); return; }

      // Upload avatar if selected
      let finalAvatarUrl: string | null = profile?.avatar_url || null;
      if (avatarFile) {
        const fileExt = avatarFile.name.split('.').pop();
        const filePath = `${userId}/avatar.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, avatarFile, { upsert: true });
        if (uploadError) throw uploadError;
        if (!uploadError) {
          const { data: { publicUrl } } = supabase.storage
            .from('avatars')
            .getPublicUrl(filePath);
          finalAvatarUrl = publicUrl;
        }
      }

      if (!finalAvatarUrl) throw new Error("Profile photo required");

      // Build profile update with all onboarding data
      const profileUpdate: TablesUpdate<'profiles'> = {
        gender: selectedGender,
        app_tour_completed: true,
      };

      if (birthDay && birthMonth && birthYear) {
        profileUpdate.birthday = `${birthYear}-${birthMonth.padStart(2, '0')}-${birthDay.padStart(2, '0')}`;
      }

      if (selectedCity) {
        profileUpdate.country_code = selectedCountry;
        profileUpdate.city = selectedCity;
        profileUpdate.neighborhood = selectedNeighborhood === '__other__'
          ? (customNeighborhood.trim() || 'Outro')
          : (selectedNeighborhood || null);
      }

      if (finalAvatarUrl) {
        profileUpdate.avatar_url = finalAvatarUrl;
      }

      if (bio.trim()) {
        profileUpdate.bio = bio.trim();
      }

      await submitResidence(residencePlan, selectedCountry, selectedCity,
        selectedNeighborhood === '__other__' ? customNeighborhood.trim() : selectedNeighborhood);

      // Save all onboarding data at once
      const { error: updateError } = await supabase
        .from('profiles')
        .update(profileUpdate)
        .eq('id', userId)
        .select('id')
        .single();

      if (updateError) {
        logger.error('Error saving onboarding profile', 'onboarding', updateError);
        toast.error(t("publicAuth.retry"));
        setIsRegistering(false);
        return;
      }

      const { error: completionError } = await supabase.rpc('complete_muxi_onboarding', {
        p_content: firstPost.trim(), p_privacy: postPrivacy,
      });
      if (completionError) throw completionError;

      justCompletedRef.current = true;
      clearOnboardingDraft(user?.email || email);

      // Refresh AuthContext profile so ProtectedRoute sees onboarding_completed=true
      await refreshProfile();

      triggerCelebrationConfetti();
      toast.success(t("auth.accountCreated"));
      navigate(returnToCommunity || '/profile', { replace: true });
    } catch (error) {
      toast.error(t("publicAuth.retry"));
    } finally {
      setIsRegistering(false);
    }
  };

  const renderStep = () => {
    switch (steps[currentStep].id) {
      case 'gender':
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="text-center px-2"
          >
            {/* Illustration */}
            <motion.div
              className="relative w-full aspect-[1.42] mx-auto mb-6 rounded-3xl overflow-hidden shadow-lg"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
            >
              <img
                src={onboardingImage(imageLanguage, 'identity', genderIdentityImg)}
                alt={t("onboardingFlow.identity")}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2">
                <Heart className="w-8 h-8 text-white drop-shadow-lg" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
            >
              <h2 className="text-2xl font-bold mb-2 text-foreground">{t("onboardingFlow.identity")}</h2>
              <p className="text-muted-foreground mb-6 max-w-sm mx-auto text-sm">{t("onboardingFlow.identityHint")}</p>
            </motion.div>

            <div className="flex flex-col gap-3 max-w-xs mx-auto">
              <Button
                variant="outline"
                className={`h-16 rounded-2xl text-base font-medium transition-all border-2 ${
                  selectedGender === 'male'
                    ? 'border-ubuntu bg-ubuntu/10 text-ubuntu shadow-lg shadow-ubuntu/20'
                    : 'hover:border-ubuntu/50 hover:bg-ubuntu/5'
                }`}
                onClick={() => handleGenderSelect('male')}
              >
                <span className="text-2xl mr-3">👨🏾</span>
                <span>{t("onboardingFlow.male")}</span>
              </Button>
              <Button
                variant="outline"
                className={`h-16 rounded-2xl text-base font-medium transition-all border-2 ${
                  selectedGender === 'female'
                    ? 'border-sankofa bg-sankofa/10 text-sankofa shadow-lg shadow-sankofa/20'
                    : 'hover:border-sankofa/50 hover:bg-sankofa/5'
                }`}
                onClick={() => handleGenderSelect('female')}
              >
                <span className="text-2xl mr-3">👩🏾</span>
                <span>{t("onboardingFlow.female")}</span>
              </Button>
              <Button
                variant="outline"
                className={`h-16 rounded-2xl text-base font-medium transition-all border-2 ${
                  selectedGender === 'other'
                    ? 'border-djembe bg-djembe/10 text-djembe shadow-lg shadow-djembe/20'
                    : 'hover:border-djembe/50 hover:bg-djembe/5'
                }`}
                onClick={() => handleGenderSelect('other')}
              >
                <span className="text-2xl mr-3">✨</span>
                <span>{t("onboardingFlow.preferNotSay")}</span>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-6">{t("onboardingFlow.required")}</p>
          </motion.div>
        );

      case 'birthday':
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="text-center px-2"
          >
            {/* Illustration */}
            <motion.div
              className="relative w-full aspect-[1.42] max-h-[22svh] mx-auto mb-6 rounded-3xl overflow-hidden shadow-lg"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
            >
              <img
                src={onboardingImage(imageLanguage, 'birthday', birthdayCakeImg)}
                alt={t("onboardingFlow.birthday")}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2">
                <Calendar className="w-8 h-8 text-white drop-shadow-lg" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
            >
              <h2 className="text-2xl font-bold mb-2 text-foreground">{registeringOwner ? businessDates(i18n.language).ownerBirthday : t("onboardingFlow.birthday")}</h2>
              {!registeringOwner && <p className="text-muted-foreground mb-6 max-w-sm mx-auto text-sm">{t("onboardingFlow.birthdayHint")}</p>}
            </motion.div>

            <div className="grid grid-cols-[1fr_1.5fr_1.1fr] gap-2 max-w-xs mx-auto mb-6">
              <select
                aria-label={t("onboardingFlow.day")}
                autoComplete="bday-day"
                className="min-w-0 w-full h-14 rounded-2xl border-2 bg-background text-foreground px-1 text-base"
                value={days.includes(Number(birthDay)) ? String(Number(birthDay)) : ''}
                onChange={event => setBirthDay(event.currentTarget.value)}
              >
                <option value="">{t("onboardingFlow.day")}</option>
                {days.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
              <select
                aria-label={t("onboardingFlow.month")}
                autoComplete="bday-month"
                className="min-w-0 w-full h-14 rounded-2xl border-2 bg-background text-foreground px-1 text-base"
                value={birthMonth ? String(Number(birthMonth)) : ''}
                onChange={event => { clearInvalidDay(birthYear, event.currentTarget.value); setBirthMonth(event.currentTarget.value); }}
              >
                <option value="">{t("onboardingFlow.month")}</option>
                {months.map(({ value, label }) => <option key={value} value={value}>{label}</option> )}
              </select>
              <select
                aria-label={t("onboardingFlow.year")}
                autoComplete="bday-year"
                className="min-w-0 w-full h-14 rounded-2xl border-2 bg-background text-foreground px-1 text-base"
                value={birthYear ? String(Number(birthYear)) : ''}
                onChange={event => { clearInvalidDay(event.currentTarget.value, birthMonth); setBirthYear(event.currentTarget.value); }}
              >
                <option value="">{t("onboardingFlow.year")}</option>
                {years.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            <div className="flex gap-3 justify-center">
              <Button
                variant="outline"
                onClick={prevStep}
                className="h-14 px-6 rounded-2xl border-2"
              >
                <ChevronLeft className="rtl:rotate-180 w-5 h-5 me-2" />{t("common.back")}</Button>
              <Button
                onClick={handleBirthdaySave}
                disabled={!validBirthday}
                className="h-14 px-8 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-lg shadow-primary/30"
              >{t("onboardingFlow.continue")}<ChevronRight className="rtl:rotate-180 w-5 h-5 ms-2" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-6 text-center">{t("onboardingFlow.required")}</p>
          </motion.div>
        );

      case 'banda':
        return <><img src={onboardingImage(imageLanguage, 'welcome', bandaCommunityImg)} alt={t("onboardingFlow.residenceTitle")} className="w-full aspect-[1.42] object-cover rounded-3xl mb-6" /><ResidenceForm country={selectedCountry} city={selectedCity} neighborhood={selectedNeighborhood}
          customNeighborhood={customNeighborhood} onCountry={setSelectedCountry} onCity={setSelectedCity}
          onNeighborhood={setSelectedNeighborhood} onCustomNeighborhood={setCustomNeighborhood}
          plan={residencePlan} onPlan={setResidencePlan} onContinue={nextStep} onBack={prevStep} /></>;

      case 'welcome':
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="text-center px-2"
          >
            {/* Welcome Illustration */}
            <motion.div
              className="relative w-full aspect-[1.42] mx-auto mb-6 rounded-3xl overflow-hidden shadow-lg"
              initial={{ scale: 0.8, opacity: 0, rotate: -5 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
            >
              <img
                src={onboardingImage(imageLanguage, 'welcome', welcomeBandaImg)}
                alt={t("entry.title")}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              <h2 className="text-3xl font-bold mb-2">
                <span className="text-gradient-primary">{getGreeting()}</span>{profile?.display_name ? `, ${profile.display_name}!` : '!'}
              </h2>
              <p className="text-lg text-muted-foreground mb-2">{t("onboardingFlow.welcomeHint")}</p>
              <p className="text-sm text-muted-foreground/80 mb-6 max-w-sm mx-auto">
                {t('onboardingFlow.profileHint')}
              </p>
            </motion.div>

            {/* Community illustration */}
            <motion.div
              className="w-full max-w-xs mx-auto mb-8 rounded-2xl overflow-hidden shadow-lg"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
            >
              <img
                src={onboardingImage(imageLanguage, 'groups', bandaCommunityImg)}
                alt={t("entry.subtitle")}
                className="w-full h-32 object-cover"
              />
            </motion.div>

            <div className="flex gap-3 justify-center">
              <Button
                variant="outline"
                onClick={prevStep}
                className="h-14 px-6 rounded-2xl border-2"
              >
                <ChevronLeft className="rtl:rotate-180 w-5 h-5 me-2" />{t("common.back")}</Button>
              <Button
                onClick={nextStep}
                className="h-14 px-8 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-lg shadow-primary/30"
              >{t("onboardingFlow.continue")}<ChevronRight className="rtl:rotate-180 w-5 h-5 ms-2" />
              </Button>
            </div>
          </motion.div>
        );

      case 'avatar':
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="text-center px-2"
          >
            {/* Illustration */}
            <motion.div
              className="relative w-full aspect-[1.42] mx-auto mb-6 rounded-3xl overflow-hidden shadow-lg"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
            >
              <img
                src={onboardingImage(imageLanguage, 'avatar', profilePhotoImg)}
                alt={t("onboardingFlow.photo")}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2">
                <Camera className="w-8 h-8 text-white drop-shadow-lg" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
            >
              <h2 className="text-2xl font-bold mb-2 text-foreground">{t("onboardingFlow.photo")}</h2>
              <p className="text-muted-foreground mb-6 text-sm">
                {t('onboardingFlow.photoHint')}
              </p>
            </motion.div>

            <motion.div
              className="relative w-36 h-36 mx-auto mb-8"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.3, type: 'spring' }}
            >
              <Avatar className="w-36 h-36 border-4 border-primary/30 shadow-xl shadow-primary/20">
                <AvatarImage src={avatarUrl || ''} />
                <AvatarFallback className="bg-gradient-to-br from-primary/20 to-sankofa/20 text-5xl">
                  {profile?.display_name?.[0]?.toUpperCase() || <User className="w-12 h-12" />}
                </AvatarFallback>
              </Avatar>
              <label
                htmlFor="avatar-upload"
                className="absolute bottom-1 right-1 w-12 h-12 rounded-full bg-gradient-primary flex items-center justify-center cursor-pointer hover:scale-105 transition-transform shadow-xl shadow-primary/40"
              >
                <Camera className="w-5 h-5 text-white" />
              </label>
              <input
                id="avatar-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleAvatarUpload}
                disabled={uploading}
              />
            </motion.div>

            {uploading && (
              <motion.div
                className="flex items-center justify-center gap-2 text-primary mb-4"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                <RefreshCw className="w-4 h-4 animate-spin" />{t("onboardingFlow.photoLoading")}</motion.div>
            )}

            <div className="flex gap-3 justify-center">
              <Button
                variant="outline"
                onClick={prevStep}
                className="h-14 px-6 rounded-2xl border-2"
              >
                <ChevronLeft className="rtl:rotate-180 w-5 h-5 me-2" />{t("common.back")}</Button>
              <Button
                onClick={nextStep}
                disabled={!avatarUrl}
                className="h-14 px-8 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-lg shadow-primary/30"
              >{t("onboardingFlow.continue")}<ChevronRight className="rtl:rotate-180 w-5 h-5 ms-2" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-6 text-center">{t("onboardingFlow.required")}</p>
          </motion.div>
        );

      case 'bio':
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="px-2"
          >
            {/* Illustration */}
            <motion.div
              className="relative w-full aspect-[1.42] mx-auto mb-6 rounded-3xl overflow-hidden shadow-lg"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
            >
              <img
                src={onboardingImage(imageLanguage, 'bio', bioStoryImg)}
                alt={t("onboardingFlow.bio")}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2">
                <Sparkles className="w-8 h-8 text-white drop-shadow-lg" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-center"
            >
              <h2 className="text-2xl font-bold mb-2 text-foreground">{t("onboardingFlow.bio")}</h2>
              <p className="text-muted-foreground mb-6 text-sm">
                {t('onboardingFlow.bioHint')}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              <Textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={t("onboardingFlow.bioPlaceholder")}
                className="min-h-[120px] rounded-2xl bg-secondary/30 border-2 focus:ring-2 focus:ring-primary focus:border-primary resize-none mb-2 text-base"
                maxLength={150}
              />
              <p className="text-sm text-muted-foreground text-right mb-6">
                {bio.length}/150
              </p>
            </motion.div>

            <div className="flex gap-3 justify-center">
              <Button
                variant="outline"
                onClick={prevStep}
                className="h-14 px-6 rounded-2xl border-2"
              >
                <ChevronLeft className="rtl:rotate-180 w-5 h-5 me-2" />{t("common.back")}</Button>
              <Button
                onClick={handleBioSave}
                className="h-14 px-8 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-lg shadow-primary/30"
              >
                {bio.trim() ? t("onboardingFlow.continue") : t("onboardingFlow.skip")}
                <ChevronRight className="rtl:rotate-180 w-5 h-5 ms-2" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-6 text-center">{t("onboardingFlow.optional")}</p>
          </motion.div>
        );

      case 'tour':
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={tourSlide}
                initial={{ opacity: 0, x: 50 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -50 }}
                className="text-center"
              >
                {/* Tour illustration */}
                <div className={`relative w-full mx-auto mb-6 rounded-3xl overflow-hidden shadow-2xl bg-gradient-to-br ${localizedTourSlides[tourSlide].bgColor}`}>
                  <img
                    src={localizedTourSlides[tourSlide].image}
                    alt={localizedTourSlides[tourSlide].title}
                    className="w-full aspect-[1.42] object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4 text-start">
                    <div className="flex items-center gap-2 mb-1">
                      {(() => {
                        const Icon = localizedTourSlides[tourSlide].icon;
                        return <Icon className="w-5 h-5 text-white" />;
                      })()}
                      <span className="text-white/80 text-sm font-medium">
                        {t('onboardingFlow.step', { current: tourSlide + 1, total: localizedTourSlides.length })}
                      </span>
                    </div>
                  </div>
                </div>

                <h3 className="text-xl font-bold mb-2 text-foreground">
                  {localizedTourSlides[tourSlide].title}
                </h3>
                <p className="text-muted-foreground mb-6 max-w-xs mx-auto text-sm">
                  {localizedTourSlides[tourSlide].description}
                </p>
              </motion.div>
            </AnimatePresence>

            {/* Dots */}
            <div className="flex justify-center gap-2 mb-6">
              {localizedTourSlides.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setTourSlide(i)}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    i === tourSlide
                      ? 'w-8 bg-gradient-primary'
                      : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/50'
                  }`}
                />
              ))}
            </div>

            {tourSlide < localizedTourSlides.length - 1 ? (
              <div className="flex gap-3 justify-center">
                <Button
                  variant="ghost"
                  onClick={() => tourSlide === 0 ? prevStep() : setTourSlide(tourSlide - 1)}
                  className="h-14 px-6 rounded-2xl"
                >
                  <ChevronLeft className="rtl:rotate-180 w-5 h-5 me-2" />{t("common.back")}</Button>
                <Button
                  onClick={() => setTourSlide(tourSlide + 1)}
                  className="h-14 px-8 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-lg shadow-primary/30"
                >{t("common.next")}<ChevronRight className="rtl:rotate-180 w-5 h-5 ms-2" />
                </Button>
              </div>
            ) : (
              <div className="flex gap-3 justify-center">
                <Button
                  variant="ghost"
                  onClick={() => setTourSlide(tourSlide - 1)}
                  className="h-14 px-6 rounded-2xl"
                >
                  <ChevronLeft className="rtl:rotate-180 w-5 h-5 me-2" />{t("common.back")}</Button>
                <Button
                  onClick={nextStep}
                  className="h-14 px-8 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-lg"
                >{t("onboardingFlow.continue")}<ChevronRight className="rtl:rotate-180 w-5 h-5 ms-2" />
                </Button>
              </div>
            )}
          </motion.div>
        );

      case 'register':
        if (isAuthenticated) {
          return (
            <div className="space-y-5 px-4 max-w-sm mx-auto">
              <h2 className="text-2xl font-bold">{t("onboardingFlow.finish")}</h2>
              <p>{t('onboardingFlow.name')}: {profile?.display_name || user?.user_metadata?.display_name || profile?.username}</p>
              <p>{t("onboardingFlow.setupRequired")}</p>
              <label className="block space-y-2">
                <span>{t('onboardingFlow.photo')}</span>
                {avatarUrl && <Avatar><AvatarImage src={avatarUrl} /><AvatarFallback><User /></AvatarFallback></Avatar>}
                <Input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarUpload} disabled={isRegistering} />
                <span className="text-xs text-muted-foreground">{t('onboardingFlow.photoFormat')}</span>
              </label>
              <label className="block space-y-2">
                <span>{t('onboardingFlow.firstPost')}</span>
                <EmojiTextarea value={firstPost} onValueChange={setFirstPost} maxLength={2000} disabled={isRegistering} placeholder={t('onboardingFlow.firstPostHint')} />
              </label>
              <label className="block space-y-2">
                <span>{t('onboardingFlow.postAudience')}</span>
                <select className="w-full rounded-lg bg-background border p-3" value={postPrivacy} onChange={e => setPostPrivacy(e.target.value as typeof postPrivacy)} disabled={isRegistering}>
                  <option value="contacts">{t('onboardingFlow.audienceContacts')}</option>
                  <option value="everyone">{t('onboardingFlow.audienceEveryone')}</option>
                  <option value="only_me">{t('onboardingFlow.audienceMe')}</option>
                </select>
              </label>
              <Button variant="outline" onClick={prevStep} disabled={isRegistering}>{t("common.back")}</Button>
              <Button onClick={handleRegister} disabled={isRegistering || !avatarUrl || !firstPost.trim()}>
                {isRegistering ? t("common.saving") : t("onboardingFlow.publishAndFinish")}
              </Button>
            </div>
          );
        }
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="px-2"
          >
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="text-center mb-6"
            >
              <img src={onboardingImage(imageLanguage, 'welcome', welcomeBandaImg)} alt={t("entry.title")} className="w-full aspect-[1.42] object-cover rounded-3xl mb-6" />
              <h2 className="text-2xl font-bold mb-2 text-foreground">{t("auth.createAccount")}</h2>
              <p className="text-muted-foreground text-sm max-w-sm mx-auto">{t("onboardingFlow.registerHint")}</p>
            </motion.div>

            <div className="space-y-4 max-w-xs mx-auto">
              <div>
                <label htmlFor="onboarding-invite" className="text-sm font-medium text-foreground mb-1.5 block">{t("onboardingFlow.invite")}</label>
                <Input
                  id="onboarding-invite"
                  value={accessCode}
                  onChange={(event) => setAccessCode(event.target.value.toUpperCase())}
                  placeholder={t("onboardingFlow.invitePlaceholder")}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby="onboarding-invite-help"
                />
                <p id="onboarding-invite-help" className="text-xs text-muted-foreground mt-2">{t("onboardingFlow.inviteHint")}</p>
                {!accessCode && <Link to="/convite-confianca" className="mt-2 inline-block text-sm text-primary underline">{trustedCopy(imageLanguage).useTrusted}</Link>}
              </div>
              {/* Display Name */}
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">{t("onboardingFlow.name")}</label>
                <div className="relative">
                  <User className="absolute start-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t("auth.displayNamePlaceholder")}
                    className={cn(
                      "ps-10 pe-10 h-12 rounded-xl bg-secondary/50 border-0 focus:ring-2 focus:ring-primary",
                      displayName.length >= 2 && "ring-2 ring-green-500"
                    )}
                    disabled={isRegistering}
                  />
                  {displayName.length >= 2 && (
                    <Check className="absolute end-3 top-1/2 -translate-y-1/2 w-5 h-5 text-green-500" />
                  )}
                </div>
              </div>

              {/* Username */}
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">{t("auth.username")}</label>
                <div className="relative">
                  <AtSign className="absolute start-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      checkUsernameAvailability(e.target.value);
                    }}
                    placeholder={t("auth.usernamePlaceholder")}
                    className={cn(
                      "ps-10 pe-10 h-12 rounded-xl bg-secondary/50 border-0 focus:ring-2 focus:ring-primary",
                      usernameAvailable === true && "ring-2 ring-green-500",
                      usernameAvailable === false && "ring-2 ring-red-500"
                    )}
                    disabled={isRegistering}
                  />
                  {username.length >= 3 && (
                    <div className="absolute end-3 top-1/2 -translate-y-1/2">
                      {isCheckingUsername ? (
                        <Loader2 className="w-5 h-5 text-muted-foreground animate-spin" />
                      ) : usernameAvailable === true ? (
                        <Check className="w-5 h-5 text-green-500" />
                      ) : usernameAvailable === false ? (
                        <X className="w-5 h-5 text-red-500" />
                      ) : null}
                    </div>
                  )}
                </div>
                {usernameAvailable === false && (
                  <p className="text-sm text-destructive mt-1">{t("auth.usernameTaken")}</p>
                )}
              </div>

              {/* Email */}
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">{t("auth.email")}</label>
                <div className="relative">
                  <Mail className="absolute start-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    type="email"
                    placeholder="nome@exemplo.com"
                    className={cn(
                      "ps-10 pe-10 h-12 rounded-xl bg-secondary/50 border-0 focus:ring-2 focus:ring-primary",
                      isEmailValid && "ring-2 ring-green-500"
                    )}
                    disabled={isRegistering}
                  />
                  {isEmailValid && (
                    <Check className="absolute end-3 top-1/2 -translate-y-1/2 w-5 h-5 text-green-500" />
                  )}
                </div>
              </div>

              {/* Password */}
              <div>
                <label htmlFor="onboarding-password" className="text-sm font-medium text-foreground mb-1.5 block">{t("auth.password")}</label>
                <div className="relative">
                  <Lock className="absolute start-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    id="onboarding-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    aria-describedby="onboarding-password-requirements"
                    placeholder="••••••••"
                    className="ps-10 pe-10 h-12 rounded-xl bg-secondary/50 border-0 focus:ring-2 focus:ring-primary"
                    disabled={isRegistering}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                <PasswordRequirementList id="onboarding-password-requirements" requirements={passwordRequirements} className="mt-2" />
              </div>
            </div>

            <div className="flex gap-3 justify-center mt-6">
              <Button
                variant="outline"
                onClick={prevStep}
                className="h-14 px-6 rounded-2xl border-2"
                disabled={isRegistering}
              >
                <ChevronLeft className="rtl:rotate-180 w-5 h-5 me-2" />{t("common.back")}</Button>
              <Button
                onClick={handleRegister}
                disabled={!isRegisterFormValid || !accessCode.trim() || isRegistering}
                className="h-14 px-8 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-lg"
              >
                {isRegistering ? (
                  <>
                    <Loader2 className="w-5 h-5 me-2 animate-spin" />{t("auth.creatingAccount")}</>
                ) : (
                  <>{t("onboardingFlow.join")}<Sparkles className="w-5 h-5 ms-2" />
                  </>
                )}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground text-center mt-4">{t("onboardingFlow.accept")}{' '}
              <Link to="/terms" className="underline hover:text-foreground">{legalLabel(i18n.resolvedLanguage || i18n.language, 'terms')}</Link>{' '}{legalLabel(i18n.resolvedLanguage || i18n.language, 'and')}{' '}
              <Link to="/privacy" className="underline hover:text-foreground">{legalLabel(i18n.resolvedLanguage || i18n.language, 'privacy')}</Link>
            </p>

            <p className="text-center text-sm text-muted-foreground mt-4">{t("auth.haveAccount")}{' '}
              <Link to={`/login${search}`} className="text-primary font-medium hover:underline">{t("auth.login")}</Link>
            </p>
          </motion.div>
        );

      default:
        return null;
    }
  };

  if (authLoading || !draftReady) {
    return <div role="status" className="min-h-screen flex items-center justify-center">{t("onboardingFlow.resuming")}</div>;
  }

  return (
    <div dir={i18n.dir()} className="min-h-screen flex flex-col bg-background overflow-x-hidden">
      {registeringOwner && <h1 className="text-center font-semibold py-2">{businessCopy(i18n.language).owner}</h1>}
      {deadline && !isAuthenticated && <p role="status" className="p-3 text-center">
        {reservationNotice(imageLanguage, deadline)}
      </p>}
      {/* Progress bar */}
      <div className="w-full h-1.5 bg-secondary/50">
        <motion.div
          className="h-full bg-primary"
          initial={{ width: 0 }}
          animate={{ width: `${((currentStep + 1) / steps.length) * 100}%` }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      </div>

      {/* Yamilook Brand Header */}
      <motion.div
        className="relative pt-8 pb-4 flex flex-col items-center"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <Button
          variant="ghost"
          size="icon"
          className="self-start ms-3 rounded-full"
          aria-label={t('common.back')}
          onClick={() => currentStep === 0 ? navigate(`/welcome${search}`) : prevStep()}
        >
          <ChevronLeft className="rtl:rotate-180 w-5 h-5" />
        </Button>
        <EntryLanguageSelector />
        <div className="bg-background">
          <YamilookLogo size="md" showTagline={false} animate={false} />
        </div>
        <p className="mt-2 text-sm font-medium text-primary/80 tracking-wide">{t("entry.subtitle")}</p>
        <div className="mt-3 px-4 py-1.5 rounded-full bg-secondary/50 text-xs font-medium text-muted-foreground">
          {t('onboardingFlow.step', { current: currentStep + 1, total: steps.length })}
          {draftReady && <span className="block text-xs mt-1" role="status">
            {draftSaved ? (resumedDraft ? t("onboardingFlow.resumed") : t("onboardingFlow.saved")) : draftSaved === false ? t("onboardingFlow.notSaved") : t("onboardingFlow.autosave")}
          </span>}
        </div>
      </motion.div>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center px-4 py-4 pb-8">
        <div className="w-full max-w-md">
          <AnimatePresence mode="wait">
            {renderStep()}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
