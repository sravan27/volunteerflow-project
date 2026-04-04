import type { GetServerSideProps } from 'next';

export const getServerSideProps: GetServerSideProps = async () => ({
  redirect: { destination: '/ai?tab=scheduling', permanent: false },
});

export default function SchedulingRedirect() { return null; }
