import type { GetServerSideProps } from 'next';

export const getServerSideProps: GetServerSideProps = async () => ({
  redirect: { destination: '/ai?tab=automations', permanent: false },
});

export default function AutomationsRedirect() { return null; }
