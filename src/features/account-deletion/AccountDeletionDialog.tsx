import { useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { accountDeletion } from './api';

export function AccountDeletionDialog({ trigger, userId }: { trigger: ReactElement; userId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const queryKey = ['account-deletion-request', userId];
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => accountDeletion('status', signal),
    enabled: open,
    retry: false,
  });
  const submit = useMutation({
    mutationFn: () => accountDeletion('submit'),
    onSuccess: (data) => client.setQueryData(queryKey, data),
  });
  const receipt = status.data?.request;
  const canRequest = !status.isFetching && !status.isError && !!status.data?.processingDays && !receipt;

  return (
    <AlertDialog open={open} onOpenChange={(next) => {
      if (submit.isPending) return;
      setOpen(next);
      if (!next) submit.reset();
    }}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('settings.deleteAccountConfirm')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('settings.accountDeletion.scope')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {receipt ? (
          <div role="status" className="space-y-1 text-sm">
            <p>{t('settings.accountDeletion.received', { count: receipt.processing_days })}</p>
            <p>{t('settings.accountDeletion.reference', { reference: receipt.id })}</p>
          </div>
        ) : status.isFetching ? (
          <p role="status" className="text-sm">{t('settings.accountDeletion.loading')}</p>
        ) : status.isError || !status.data?.processingDays ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm">{t('settings.accountDeletion.unavailable')}</p>
            {status.isError && <Button type="button" variant="outline" onClick={() => void status.refetch()}>
              {t('common.retry')}
            </Button>}
          </div>
        ) : (
          <p className="text-sm">{t('settings.accountDeletion.estimate', { count: status.data.processingDays })}</p>
        )}
        {submit.isError && <p role="alert" className="text-sm text-destructive">
          {t('settings.accountDeletion.submitError')}
        </p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={submit.isPending}>
            {receipt ? t('common.close') : t('common.cancel')}
          </AlertDialogCancel>
          {canRequest && <AlertDialogAction
            disabled={submit.isPending}
            onClick={(event) => {
              event.preventDefault();
              submit.mutate();
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {t(submit.isPending ? 'settings.accountDeletion.sending' : 'settings.accountDeletion.request')}
          </AlertDialogAction>}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
